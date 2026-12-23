#!/usr/bin/env bash
# PEIRUMAN 安全部署：预检 -> DB/构建快照 -> 幂等迁移 -> build -> 重启 -> 健康检查 -> 失败回滚
# 说明见 DEPLOY-RECOVERY-2026-12-23.md。本脚本不会读取/打印 .env 的值。
#
# 用法：
#   bash scripts/deploy-safe.sh --dry-run     # 只打印计划+预检，不写任何文件、不重启
#   bash scripts/deploy-safe.sh               # 真实部署（须业主确认后在生产 VPS 执行）
#   ROLLBACK_DB=1 bash scripts/deploy-safe.sh # 失败时连 DB 一起回滚（见下方警告，默认关）
#
# 环境变量（均可选）：
#   APP_DIR        应用目录（默认：脚本所在仓库根）
#   PM2_APP        PM2 进程名（默认 peiruman）
#   HEALTH_URL     健康检查地址（默认 http://127.0.0.1:3000/api/health）
#   HOME_URL       首页冒烟地址（默认 http://127.0.0.1:3000/）
#   MIGRATIONS     空格分隔的 prisma/ 下幂等迁移脚本名；
#                  默认 "add-refund-fields.js add-staff-activation.js encrypt-sensitive-fields.js"
#                  设 MIGRATIONS="" 可跳过迁移（仅纯前端发布时）。
#   SKIP_RESTART=1 不重启 PM2（仅本地演练；健康检查随之跳过并明确标注）
#   HEALTH_TRIES   健康检查重试次数（默认 30，每次间隔 2s）
#
# 警告（DB 回滚）：默认失败只回滚构建产物(.next)+重启，不动数据库——因为部署窗口内
# 可能已有新订单/付款落库，整库回滚会丢单。仅当迁移本身写坏数据且业主确认接受
# 「快照时刻之后的数据丢失」时，才用 ROLLBACK_DB=1；回滚前会先把当前 DB 另存一份。
set -uo pipefail

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) echo "未知参数: $arg（只支持 --dry-run / --help）" >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${APP_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
PM2_APP="${PM2_APP:-peiruman}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
HOME_URL="${HOME_URL:-http://127.0.0.1:3000/}"
MIGRATIONS="${MIGRATIONS-add-refund-fields.js add-staff-activation.js encrypt-sensitive-fields.js}"
HEALTH_TRIES="${HEALTH_TRIES:-30}"
STAMP="$(date +%Y%m%d-%H%M%S)"
SNAP_DIR="$APP_DIR/backups/deploy-$STAMP"
STATE_FILE="$SNAP_DIR/deploy-state.txt"

log() { echo "[deploy-safe $(date +%H:%M:%S)] $*"; }
fail() { echo "[deploy-safe] ✗ $*" >&2; exit 1; }

cd "$APP_DIR" || fail "无法进入 APP_DIR=$APP_DIR"

# ---------- 1. 预检（dry-run 也跑；只读） ----------
log "APP_DIR=$APP_DIR PM2_APP=$PM2_APP DRY_RUN=$DRY_RUN"
[ -f package.json ] || fail "package.json 不存在，这里不是应用目录"
[ -f scripts/backup.mjs ] || fail "scripts/backup.mjs 不存在，无法做 DB 快照"
[ -f scripts/verify-backup.mjs ] || fail "scripts/verify-backup.mjs 不存在"
command -v node >/dev/null || fail "node 不在 PATH"
command -v curl >/dev/null || fail "curl 不在 PATH（健康检查需要）"
if [ "${SKIP_RESTART:-0}" != "1" ] && [ "$DRY_RUN" != "1" ]; then
  command -v pm2 >/dev/null || fail "pm2 不在 PATH（或设 SKIP_RESTART=1 仅演练）"
fi
if [ ! -f .env ]; then
  [ "$DRY_RUN" = "1" ] && log "⚠ .env 不存在（dry-run 容忍；生产部署前必须存在）" \
                      || fail ".env 不存在，禁止部署"
fi
for m in $MIGRATIONS; do
  [ -f "prisma/$m" ] || fail "迁移脚本 prisma/$m 不存在"
done
# 磁盘空间：快照含 .next 副本，至少留 2GB
AVAIL_KB="$(df -Pk "$APP_DIR" | awk 'NR==2{print $4}')"
if [ -n "${AVAIL_KB:-}" ] && [ "$AVAIL_KB" -lt 2097152 ]; then
  fail "可用磁盘 <2GB（${AVAIL_KB}KB），先清理旧备份再部署"
fi
log "预检通过：node=$(node -v) 可用磁盘=$((AVAIL_KB/1024))MB 迁移=[${MIGRATIONS:-无}]"
if command -v git >/dev/null && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  log "git HEAD=$(git rev-parse --short HEAD 2>/dev/null || echo unknown) 未提交改动文件数=$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
fi

if [ "$DRY_RUN" = "1" ]; then
  cat <<EOF
[dry-run] 计划（未执行任何一步）：
  1) DB 快照: node scripts/backup.mjs backups  +  node scripts/verify-backup.mjs <新备份目录>
  2) 构建快照: cp -a .next -> $SNAP_DIR/next-prev （.next 不存在则记录无旧构建）
  3) 迁移(幂等): ${MIGRATIONS:-（跳过）}   # 禁止 prisma db push 覆盖生产库
  4) 构建: npm run build
  5) 重启: pm2 restart $PM2_APP --update-env
  6) 健康检查: GET $HEALTH_URL 期望 {"ok":true,"db":"up"}；GET $HOME_URL 期望 200
  7) 任一步失败: 恢复 .next 快照 + pm2 restart + 再次健康检查；
     DB 默认不回滚（防丢部署窗口订单），ROLLBACK_DB=1 时才整库回滚（先另存当前库）。
[dry-run] 结束，未写文件、未迁移、未构建、未重启。
EOF
  exit 0
fi

# ---------- 并发锁 ----------
mkdir -p backups logs
exec 9>"backups/.deploy.lock"
if ! flock -n 9; then fail "已有部署在运行（backups/.deploy.lock 被占），退出"; fi

mkdir -p "$SNAP_DIR"
{
  echo "stamp=$STAMP"
  echo "app_dir=$APP_DIR"
  echo "pm2_app=$PM2_APP"
  echo "migrations=$MIGRATIONS"
  echo "rollback_db=${ROLLBACK_DB:-0}"
  command -v git >/dev/null && echo "git_head=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
} > "$STATE_FILE"

DB_BACKUP_DIR=""
NEXT_SNAP=""
DEPLOY_OK=0

health_check() {
  local tries="$1" i body code
  for i in $(seq 1 "$tries"); do
    body="$(curl -sS --max-time 5 "$HEALTH_URL" 2>/dev/null || true)"
    if echo "$body" | grep -q '"ok":true' && echo "$body" | grep -q '"db":"up"'; then
      code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$HOME_URL" 2>/dev/null || echo 000)"
      if [ "$code" = "200" ]; then log "✓ 健康检查通过（第 $i 次）：$body 首页=$code"; return 0; fi
      log "健康接口 ok 但首页=$code，继续等…"
    fi
    sleep 2
  done
  log "✗ 健康检查 $tries 次未通过，最后响应：${body:-<无>}"
  return 1
}

restart_app() {
  if [ "${SKIP_RESTART:-0}" = "1" ]; then log "⚠ SKIP_RESTART=1：未重启、未做真实健康检查（演练模式）"; return 0; fi
  pm2 restart "$PM2_APP" --update-env
}

rollback() {
  local reason="$1"
  log "⚠ 开始回滚，原因：$reason"
  if [ -n "$NEXT_SNAP" ] && [ -d "$NEXT_SNAP" ]; then
    rm -rf .next.rollback-tmp
    [ -d .next ] && mv .next .next.rollback-tmp
    cp -a "$NEXT_SNAP" .next && log "已恢复旧构建 .next（坏构建留 .next.rollback-tmp 供排查）"
  else
    log "⚠ 无旧构建快照可恢复（首次部署？），只能靠 DB 快照+旧代码包人工恢复，见 DEPLOY-RECOVERY 文档"
  fi
  if [ "${ROLLBACK_DB:-0}" = "1" ] && [ -n "$DB_BACKUP_DIR" ] && [ -f "$DB_BACKUP_DIR/dev.db" ]; then
    # 解析 DATABASE_URL 的 file: 路径（只取路径，不打印整行）
    local db_rel db_path
    db_rel="$(grep -E '^\s*DATABASE_URL\s*=' .env 2>/dev/null | head -1 | sed -E 's/^[^=]*=\s*"?file:([^"?]+).*/\1/')"
    db_path="prisma/${db_rel:-prod.db}"
    log "⚠ ROLLBACK_DB=1：整库回滚 $db_path（快照后新数据将丢失，当前库先另存）"
    [ "${SKIP_RESTART:-0}" = "1" ] || pm2 stop "$PM2_APP" || true
    [ -f "$db_path" ] && cp -a "$db_path" "$SNAP_DIR/db-before-rollback.db"
    cp -a "$DB_BACKUP_DIR/dev.db" "$db_path"
    rm -f "$db_path-wal" "$db_path-shm"
    command -v sqlite3 >/dev/null && log "回滚库 integrity_check: $(sqlite3 -readonly "$db_path" 'PRAGMA integrity_check;' 2>&1 | head -1)"
  else
    log "DB 未回滚（默认；迁移均为幂等加列/加密，旧代码可兼容。如需整库回滚见文档）"
  fi
  restart_app || log "✗ 回滚后重启失败，立即人工介入：pm2 logs $PM2_APP"
  if [ "${SKIP_RESTART:-0}" != "1" ]; then
    health_check 15 && log "✓ 回滚后健康检查通过，站点已恢复旧版本" \
                    || log "✗ 回滚后仍不健康！人工介入：pm2 logs $PM2_APP / nginx error log / $STATE_FILE"
  fi
  echo "result=rolled-back reason=$reason" >> "$STATE_FILE"
}

on_exit() {
  local rc=$?
  if [ "$DEPLOY_OK" != "1" ] && [ "$rc" != "0" ]; then rollback "exit=$rc"; fi
}
trap on_exit EXIT

# ---------- 2. DB 快照 + 校验 ----------
log "步骤1/6 DB 快照…"
BEFORE="$(ls -1d backups/20* 2>/dev/null | sort | tail -1 || true)"
node scripts/backup.mjs backups || fail "DB 快照失败，禁止继续部署"
DB_BACKUP_DIR="$(ls -1d backups/20* 2>/dev/null | sort | tail -1 || true)"
[ -n "$DB_BACKUP_DIR" ] && [ "$DB_BACKUP_DIR" != "$BEFORE" ] || fail "未找到本次新生成的备份目录"
node scripts/verify-backup.mjs "$DB_BACKUP_DIR" || fail "备份校验未通过，禁止继续部署"
echo "db_backup=$DB_BACKUP_DIR" >> "$STATE_FILE"
log "✓ DB 快照已校验：$DB_BACKUP_DIR"

# ---------- 3. 构建快照 ----------
log "步骤2/6 构建快照…"
if [ -d .next ]; then
  NEXT_SNAP="$SNAP_DIR/next-prev"
  cp -a .next "$NEXT_SNAP" || fail ".next 快照拷贝失败"
  echo "next_snapshot=$NEXT_SNAP" >> "$STATE_FILE"
  log "✓ 旧构建已快照：$NEXT_SNAP"
else
  log "⚠ 无现有 .next（首次部署），失败时无旧构建可回滚"
fi

# ---------- 4. 幂等迁移（禁止 db push） ----------
log "步骤3/6 迁移（幂等脚本，禁止 db push）…"
for m in $MIGRATIONS; do
  log "  node prisma/$m"
  node "prisma/$m" || fail "迁移 prisma/$m 失败"
done
log "✓ 迁移完成"

# ---------- 5. 构建 ----------
log "步骤4/6 npm run build…"
npm run build || fail "build 失败"
log "✓ build 完成"

# ---------- 6. 重启 + 健康检查 ----------
log "步骤5/6 重启 $PM2_APP…"
restart_app || fail "pm2 restart 失败"
log "步骤6/6 健康检查…"
if [ "${SKIP_RESTART:-0}" = "1" ]; then
  log "⚠ 演练模式跳过健康检查，本次结果不得标记为生产部署成功"
else
  health_check "$HEALTH_TRIES" || fail "健康检查未通过"
fi

DEPLOY_OK=1
echo "result=ok db_backup=$DB_BACKUP_DIR" >> "$STATE_FILE"
log "✓ 部署成功。快照保留在 $SNAP_DIR 与 $DB_BACKUP_DIR（确认稳定 24h 后再清理旧快照）"
log "提醒：存量员工已被激活链接流程锁定需超管逐个重发；加密后勿换 FIELD_ENCRYPTION_KEY/AUTH_SECRET。"

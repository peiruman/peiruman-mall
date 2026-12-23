// 备份状态只读探查（异常预警页/系统设置共用）：只读固定备份目录的文件 mtime 与 manifest，
// 不执行任何命令、不接受用户传入路径（目录仅来自服务端环境变量 BACKUP_DIR 或项目根 backups/，
// 与 scripts/backup.mjs 默认输出目录一致）。不回传服务器绝对路径，避免泄露部署结构。
import fs from "fs";
import path from "path";

export type BackupStatus = {
  configured: boolean; // 目录存在且至少有一份备份
  dirLabel: string; // 仅展示相对名，不暴露绝对路径
  count: number; // 备份份数（顶层条目数，忽略锁文件）
  latestName: string | null;
  latestAt: Date | null; // 最近一份备份的 mtime
  ageHours: number | null;
  stale: boolean; // 超过 48 小时未备份（每日 cron 应至少每天一份）
  integrity: string | null; // 最近一份 manifest.json 的 integrity_check 结果（ok/其它/null=无清单）
};

export function getBackupStatus(): BackupStatus {
  const dir = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
  const base: BackupStatus = {
    configured: false, dirLabel: "backups/", count: 0,
    latestName: null, latestAt: null, ageHours: null, stale: true, integrity: null,
  };
  let entries: string[];
  try { entries = fs.readdirSync(dir).filter(n => !n.startsWith(".")); }
  catch { return base; } // 目录不存在 = 未配置本地备份（异地备份本站无法探查，需人工确认）
  let latest: { name: string; mtime: Date } | null = null;
  for (const name of entries) {
    try {
      const st = fs.statSync(path.join(dir, name));
      if (!latest || st.mtime > latest.mtime) latest = { name, mtime: st.mtime };
    } catch { /* 条目被并发清理时跳过 */ }
  }
  if (!latest) return base;
  let integrity: string | null = null;
  try {
    const manifestPath = path.join(dir, latest.name, "manifest.json");
    const st = fs.statSync(manifestPath);
    if (st.isFile() && st.size < 1024 * 1024)
      integrity = JSON.parse(fs.readFileSync(manifestPath, "utf8"))?.integrity ?? null;
  } catch { /* 无 manifest（旧式备份）时 integrity 保持 null，页面标注未经校验 */ }
  const ageHours = Math.max(0, (Date.now() - latest.mtime.getTime()) / 36e5);
  return {
    configured: true, dirLabel: "backups/", count: entries.length,
    latestName: latest.name, latestAt: latest.mtime,
    ageHours: Math.round(ageHours * 10) / 10, stale: ageHours > 48, integrity,
  };
}

export function backupStatusText(b: BackupStatus): string {
  if (!b.configured || !b.latestAt)
    return "未探查到本地备份（backups/ 目录不存在或为空）：请确认服务器 cron 每日备份已加、异地同步已配；本站无法探查异地副本。";
  const when = b.latestAt.toLocaleString("zh-CN", { timeZone: "America/Sao_Paulo" });
  const age = b.ageHours != null && b.ageHours < 48
    ? `约 ${b.ageHours} 小时前` : `已超过 ${Math.floor((b.ageHours || 0) / 24)} 天`;
  const check = b.integrity === "ok" ? "integrity_check 通过"
    : b.integrity ? `integrity_check=${b.integrity}（不可靠，勿用它恢复）` : "无校验清单（未经校验）";
  return `最近备份 ${when}（${age}，共 ${b.count} 份，${check}）${b.stale ? "；⚠️ 超过48小时未备份，请检查服务器 cron" : ""}。异地副本本站无法探查，需人工确认已加密同步。`;
}

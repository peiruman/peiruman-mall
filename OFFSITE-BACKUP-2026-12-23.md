# PEIRUMAN 加密异地备份方案（2026-12-23，R-A12）

> **状态标注：本文为方案与操作步骤，异地备份尚未实际执行。** 本地备份已存在
> （`scripts/backup.mjs` 每日 cron + SHA256 清单 + integrity_check，见 `BACKUP-RESTORE-2026-12-22.md`；
> A 阶段基线备份 `backups/stage-a-20261223-031306/`、git tag `stage-a-before-20261223`）。
> 异地副本、加密上传、恢复演练须按本文在生产 VPS 上执行并留记录后，R-A12 才算完成。

## 一、原则

- 备份含订单/客户/CPF/证件等 LGPD 敏感数据：**先加密、后异地**，明文永不离开服务器，明文永不进 Git/代码包。
- 加密密钥与备份分开保管：私钥只在业主线下（密码管理器/离线介质），服务器上只放公钥——服务器被攻破也解不开历史备份。
- 3-2-1：至少 3 份副本、2 种介质、1 份异地（对象存储或另一台机器）。
- 备份成功不等于可恢复：每季度恢复演练（见第五节），超 48 小时无新异地副本要报警。

## 二、方案 A：age 加密 + rclone 上传（推荐）

```bash
# 1) 业主本机（Windows/WSL 或任意离线环境）生成密钥对，私钥线下保管，切勿上传服务器
age-keygen -o peiruman-backup-key.txt        # 输出 public key: age1...
# 把私钥文件存入密码管理器 + 一份离线介质；公钥记为 AGE_RECIPIENT

# 2) 生产 VPS 安装工具（Ubuntu 24.04）
sudo apt-get update && sudo apt-get install -y age rclone sqlite3

# 3) 配置 rclone 远程（对象存储：S3 兼容均可，如 Cloudflare R2 / Backblaze B2 / AWS S3）
rclone config   # 新建 remote 名 peiruman-offsite，填服务商密钥（只给该桶写权限的受限密钥）
```

每日备份脚本（在现有 `scripts/backup.mjs` 之后追加，示意——上线前在 VPS 上实测再启用 cron）：

```bash
#!/usr/bin/env bash
set -euo pipefail
cd /var/www/peiruman-mall
AGE_RECIPIENT="age1..."            # ← 业主公钥
REMOTE="peiruman-offsite:peiruman-backups"
node scripts/backup.mjs backups    # 现有本地备份：VACUUM INTO + uploads + SHA256 清单
LATEST=$(ls -1d backups/20* | sort | tail -1)
STAMP=$(basename "$LATEST")
tar czf - "$LATEST" | age -r "$AGE_RECIPIENT" > "/tmp/peiruman-${STAMP}.tar.gz.age"
sha256sum "/tmp/peiruman-${STAMP}.tar.gz.age" > "/tmp/peiruman-${STAMP}.tar.gz.age.sha256"
rclone copy "/tmp/peiruman-${STAMP}.tar.gz.age"        "$REMOTE/daily/"
rclone copy "/tmp/peiruman-${STAMP}.tar.gz.age.sha256" "$REMOTE/daily/"
rm -f "/tmp/peiruman-${STAMP}.tar.gz.age"*
# 保留策略清理（见第三节）：rclone delete --min-age 按层执行，启用前先 --dry-run 核对
```

cron 示例（每日 03:00 本地备份后 03:30 异地，避开业务高峰；与现有 03:00 备份/10 分钟自动化错开）：

```cron
30 3 * * * /var/www/peiruman-mall/deploy/offsite-backup.sh >> /var/log/peiruman-offsite.log 2>&1
```

## 三、方案 B：rclone crypt（备选）

若不想引入 age，可用 `rclone config` 建 crypt 远程（文件名+内容加密，口令线下保管），
再 `rclone sync backups/ peiruman-crypt:daily/`。注意：crypt 口令丢失=备份不可恢复；
且服务器持有口令，服务器被攻破时历史备份可被解密——安全性弱于方案 A（公钥加密），故仅作备选。

## 四、保留策略（建议，业主确认后生效）

| 层 | 保留 | 说明 |
|---|---|---|
| 每日 | 14 天 | 覆盖误删/逻辑错误发现窗口 |
| 每周 | 8 周 | 每周一那份转存 `weekly/` |
| 每月 | 12 个月 | 每月 1 日那份转存 `monthly/`，对齐财务月结 |
| 源码基线 | 长期 | git tag（如 `stage-a-before-20261223`）+ 阶段备份包，与 DB 备份分开 |

清理用 `rclone delete --min-age 14d $REMOTE/daily/` 等，**首次启用必须 `--dry-run` 人工核对清单**；
对象存储开启版本控制/对象锁（Object Lock）防勒索删除，桶权限只给备份专用受限密钥。

## 五、恢复演练（季度，记录留档）

1. 在**非生产**机器（新 VPS/本地）下载最新异地副本 + `.sha256`，先校验和一致。
2. 用业主私钥解密：`age -d -i peiruman-backup-key.txt peiruman-<日期>.tar.gz.age | tar xzf -`
3. 对解出的 DB 跑 `sqlite3 <db> "PRAGMA integrity_check;"`，应为 `ok`；数关键表行数（订单/用户/商品）与备份清单核对。
4. 按 `BACKUP-RESTORE-2026-12-22.md`「新服务器恢复教程」起服务，冒烟：首页、`/conta` 登录、`/admin`、`/agent`、`/api/health`，`npm test` 全绿。
5. 记录：演练日期、备份日期、校验和、恢复耗时、问题与处理；写入本文件附录或新演练报告。
6. 本地快速演练可用现有 `npm run backup:drill`（只验本地副本可复制+校验和，不替代异地解密演练）。

## 六、报警与后台可见（R-A12 验收项，未实现）

- 备份脚本失败/超 48 小时无新异地副本：邮件或 WhatsApp 通知业主（依赖邮件通道已通）。
- 后台显示最近备份时间/异地状态：当前后台无法探查异地状态（已登记缺失），需新增只读状态文件由脚本写入、后台读取——属后续开发，本文不冒充已实现。

## 七、待业主决策/提供

1. 对象存储选型与账号（R2/B2/S3 均可，费用通常每月几元级，按实际账单）——**未开通前异地备份无法执行**。
2. age 私钥保管方式（密码管理器+离线介质，至少两处）。
3. 保留策略天数确认（第三节建议值）。
4. 生产 VPS 上执行安装与首次上传时，按「一步一步、中文说明」陪跑，并截图/日志留档（R-A13 一并核对：ufw、3000 不外露、`.env`/DB 权限 600、fail2ban、SSH 密钥、演示账号清理）。

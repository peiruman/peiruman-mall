# 安全部署 / 快照 / 健康检查 / 失败回滚说明（2026-12-23）

> 脚本：`scripts/deploy-safe.sh`（新增，未改 src/prisma/tests）。
> **状态：脚本已写并通过 `bash -n` 与 `--dry-run` 本地验证；未在生产 VPS 执行过，
> 生产部署须业主确认后执行，执行结果留档前不得标记「已部署/已验证」。**

## 一、它解决什么

过去部署靠手工解压覆盖 + build + restart，失败时无自动回滚、无部署前快照校验。
本脚本把顺序固定为：**预检 → DB 快照并校验 → 旧构建快照 → 幂等迁移 → build →
PM2 重启 → 健康检查 → 任一步失败自动回滚旧构建并复检**。

## 二、流程细节

| 步 | 动作 | 失败处理 |
|---|---|---|
| 0 预检 | 应用目录、node/curl/pm2、`.env` 存在（只查存在不读值）、迁移脚本存在、磁盘 ≥2GB、git HEAD 记录 | 直接退出，未动任何东西 |
| 并发锁 | `backups/.deploy.lock` flock | 已有部署在跑则退出 |
| 1 DB 快照 | `node scripts/backup.mjs backups`（VACUUM INTO+uploads+SHA256 清单）后 `node scripts/verify-backup.mjs <新目录>`（校验和+integrity_check+核心表行数） | 快照或校验失败**禁止继续** |
| 2 构建快照 | `cp -a .next backups/deploy-<时间戳>/next-prev`，状态写 `deploy-state.txt` | 拷贝失败退出（此时 DB 未迁移、站点未动） |
| 3 迁移 | 依次 `node prisma/add-refund-fields.js`、`add-staff-activation.js`、`encrypt-sensitive-fields.js`（均幂等）；**禁止 `prisma db push` 覆盖生产库** | 触发回滚（旧构建+重启+复检） |
| 4 构建 | `npm run build`（含 prisma generate） | 同上回滚 |
| 5 重启 | `pm2 restart peiruman --update-env`（单实例 fork，禁止 cluster，见 R-A14） | 同上回滚 |
| 6 健康检查 | 每 2s 轮询 `http://127.0.0.1:3000/api/health` 期望 `{"ok":true,"db":"up"}` 且首页 200，最多 30 次 | 同上回滚 |

回滚动作：坏 `.next` 移到 `.next.rollback-tmp` 留排查 → 恢复 `next-prev` → PM2 重启 →
再健康检查 15 次 → 结果写 `deploy-state.txt`。回滚后仍不健康时脚本明确喊人工介入
（`pm2 logs peiruman`、nginx error log、状态文件路径），不假报成功。

### DB 为什么默认不回滚

部署窗口内可能已有新订单/付款 webhook 落库；整库回滚到快照会**丢单丢钱**。
三支迁移都是幂等加列/加密，旧代码可兼容新结构，故默认只回滚构建。
仅当迁移写坏数据、且业主确认接受「快照时刻之后数据丢失」时，才
`ROLLBACK_DB=1 bash scripts/deploy-safe.sh`：脚本会先停 PM2、把当前库另存为
`backups/deploy-<时间戳>/db-before-rollback.db`、再恢复快照库并 integrity_check。

## 三、用法

```bash
cd /var/www/peiruman-mall          # 生产实际路径以 VPS 为准
bash scripts/deploy-safe.sh --dry-run   # 先看计划（只读，不写文件）
bash scripts/deploy-safe.sh             # 业主确认后真实部署
MIGRATIONS="" bash scripts/deploy-safe.sh        # 纯前端发布、跳过迁移
HEALTH_URL=http://127.0.0.1:3000/api/health PM2_APP=peiruman bash scripts/deploy-safe.sh
```

部署前人工确认清单（脚本替代不了）：
1. 更新包已解压覆盖且为**最新包**（旧命令/旧包不用；包须含 next.config.js 等完整文件）。
2. 避开工作时段：`add-staff-activation.js` 会锁定存量非超管员工，超管须逐个重发激活链接。
3. 加密后勿更换 `FIELD_ENCRYPTION_KEY`/`AUTH_SECRET`（换了已加密字段解不开）。
4. Hostinger 面板先打一次快照作第二层保险（仅保留约 1 天、只能恢复原 VPS，不能替代 DB 快照）。
5. 部署后冒烟：首页、`/conta` 登录、`/admin`、`/agent`、商品页、结账页（不真实付款除非业主授权小额测试）。

## 四、灾难恢复（整机没了）

按 `BACKUP-RESTORE-2026-12-22.md`「新服务器恢复教程」+ `OFFSITE-BACKUP-2026-12-23.md`
异地解密流程：新 VPS 装 Node20+/Nginx/PM2 → 解压源码包 → `.env` 按 `.env.example` 键名重填
（密钥业主保管，不进代码包）→ 放回解密后的 DB（勿 db push）→ 跑幂等迁移 →
`npm run build && pm2 start deploy/ecosystem.config.cjs` → Nginx+HTTPS → DNS 切换 → 冒烟+`npm test`。
前提：异地备份已实际开通并演练过（目前未开通，见 `OFFSITE-BACKUP-SELECTION-2026-12-23.md` 待授权）；
未开通前整机灾难只能靠 Hostinger 周备份（最近 2 份）+ 本地源码包，数据丢失窗口最长约一周——
这是当前最大恢复风险，须业主知晓。

## 五、验证记录（本地，2026-12-23）

- `bash -n scripts/deploy-safe.sh` 通过。
- `bash scripts/deploy-safe.sh --dry-run` 在本地仓库跑通：预检通过（node v24.22.1、
  磁盘充足、三支迁移脚本存在）、打印完整计划、未写文件未重启，退出码 0。
- **未验证**：生产 VPS 真实部署、真实回滚触发、PM2 重启与健康检查在生产的表现、
  `ROLLBACK_DB=1` 路径。首次生产使用建议低峰期执行并全程留日志。

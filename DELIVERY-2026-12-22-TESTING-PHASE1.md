# PEIRUMAN 交付报告：强制测试规范 + 第一阶段盘点 + 完整备份（2026-12-22）

## 修改清单
- 备份先行：backups/20261222-225236/（源码 tar.gz + ROLLBACK.md + manifest.json，sha256 见 manifest）。
- Playwright E2E：playwright.config.ts（桌面 1440 + 手机 390）、tests/e2e/（代理登录/导航逐项/底部五栏抽屉/退出当前/退出所有/退出后权限/注册/冒烟/BUG-005 通知/18 模块盘点）。沙箱 Chromium 无网络，helpers 路由拦截 Node 代理；CI 真浏览器直连。
- 核心用例：tests/core/core.test.mjs（登录、注册、实名审核、订单库存佣金、退款冲销、提现审核、退出会话权限），临时库+mock 支付。
- CI/门禁：.github/workflows/ci.yml；本地 npm run pre-deploy（备份检查→tsc→构建→核心+E2E，失败非零退出阻止打包部署）；npm test / test:core / test:e2e。
- BUG-005 修复：通知条目可点跳转（link 优先，类型推导订单/退货/审核/财务页）、点击即标已读、全部已读广播事件顶栏角标即时清零、API 返回 unread。
- BUG-007 修复：16 个代理页会话失效守卫 redirect，不再空引用崩溃。
- 盘点与方案：PHASE1-INVENTORY-2026-12-22.md（18 模块、BUG-001~010、总部后台移动端 A–E 分阶段、整改/上线条件）。
- 完整备份：BACKUP-RESTORE-2026-12-22.md + 独立备份包 + 本地 Git（commit 269e792，tag phase1-inventory-20261222）。私有 GitHub 需用户账号授权，未上传。

## 测试报告（真实运行）
- tsc --noEmit：通过。next build：通过（npm test 内）。
- 核心用例：7/7 通过（登录失败拒绝+代理/商家登录、顾客注册、代理实名审核、下单库存佣金、退款佣金冲销、提现审核打款、退出当前/所有/权限）。
- Playwright E2E：19 通过、1 跳过（桌面跳过手机五栏用例）、0 失败，桌面+手机双项目。BUG-001~005 复测证据即上述用例。
- 截图：test-results/screenshots/（home-desktop.png、home-mobile.png、admin-notifications.png）；JSON 报告 test-results/e2e-results.json（本地，不入更新包）。
- 干净目录恢复验证：通过（备份包解压→npm ci→prisma generate/db push/seed→next build→start 3200→首页/parceiros 200、/api/auth/me 正常；演练解压时跳过 public/videos 与 .git 以省空间，包内完整）。

## 未测试标注（不得宣称完成）
真实 Mercado Pago 收款/退款（截图 R$67.62 退款确认待用户 MP 后台确认）、真实邮件送达、iOS/Android 真机、代理域名真实绑定、活体服务商（未接入，人工审核）、批量下载跨域、商品详情逐个、真实结账全流程。
上线条件：pre-deploy 全绿 + MP 小额真实支付/退款人工确认 + 真机验收 + 恢复验证通过。
回滚：backups/20261222-225236/ROLLBACK.md。
部署注明：解压覆盖后在服务器执行 node prisma/add-refund-fields.js（幂等，勿 db push），再 npm run build && pm2 restart peiruman。

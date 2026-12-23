# PEIRUMAN V1.1 A2 安全补漏验收报告（2026-12-23）
状态：A2完成即停，不进B实施（B仅规划原型），未部署生产，未真实资金。
备份：backups/stage-a2-before/ tag stage-a2-before-20261223。
## 代码补漏
- 金额整数分 src/lib/money.ts 接入佣金/退款/提现/钱包等资金点；Float全量Decimal迁移评估：存量字段多、SQLite Decimal为数值亲和，强行全改风险高，采用整数分计算+DB约束过渡，列未完成。
- DB防重复 prisma/add-a2-constraints.js：paymentId部分唯一索引、Commission/WalletTransaction幂等键+唯一索引，先查重复。
- CPF/Pix加密 prisma/encrypt-cpf-pix.js + fieldCrypto盲索引HMAC+AES-GCM双写、密钥轮换函数、明文兼容读。
- 安全部署 scripts/deploy-safe.sh + DEPLOY-RECOVERY-2026-12-23.md；生产只读 A2-PROD-READONLY-2026-12-23.md；异地选型 OFFSITE-BACKUP-SELECTION-2026-12-23.md（推荐R2月$0-1.67待授权）；R-A逐项 A2-RA-TABLE-2026-12-23.md。
## B规划原型（优先交付）
B-STAGE-PLAN-PROTOTYPE-2026-12-23.md + prototypes/admin-b-prototype.html：盘点表/问题清单/十大中心/可视化装修/手机底栏八宫格/草稿预览发布/验收标准。未改后台业务代码实施。
## 测试证据（原始日志 test-results/ 与 /tmp/a2-test.log 摘要）
核心7/7、A阶段10/10、A2 16/16（库存超时/取消/退款回补/部分退货/换货回滚、TOTP恢复码激活账号恢复、代理隔离越权、佣金冲销钱包对账、CSP限流优惠、回调重复乱序超时）；tsc通过。
E2E首跑19通过/2跳过/1失败：2跳过=桌面项目跳过仅手机用例（agent-auth-nav手机五栏、checkout-scroll，均在mobile项目运行）；1失败=手机注册flaky，注册成功后页面跳转销毁evaluate上下文，断言本身未放宽，改为poll重试同一role=customer断言后待复跑确认。
94页UX巡检本轮未重跑（上一轮77截图在ux-inspection/），列未完成。
## 未完成/待授权
真实MP/提现/分佣/NF-e、真机、生产VPS内部加固、CSP宽版强制、Float全量Decimal、异地备份实际开通（需选型绑卡）、94页巡检重跑、E2E修复后全量复跑。
部署（确认后）：add-refund-fields/add-staff-activation/encrypt-sensitive-fields/add-a2-constraints/encrypt-cpf-pix 幂等脚本后build重启，勿db push。

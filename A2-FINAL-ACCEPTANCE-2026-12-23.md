# PEIRUMAN V1.1 A2 最终收尾验收报告（2026-12-23）

> 范围与纪律：本地临时库 + 生产 build + 沙箱 Chromium（`/opt/hatch/bin/hatch-chromium-sandbox`）。
> **未部署生产、未真实资金（无真实支付/退款/提现/开票）、未高风险迁移、未改业务逻辑、未上传、未联系用户。**
> 生产仅公开面只读 `curl`。发现的明确 bug 只报告未擅改（见 §9 遗漏清单）。
> 基线：git `4d96f7f`，tag `stage-a2-complete-20261223`（HEAD 指向该 tag）。
> 原始日志目录：`~/workspace/peiruman-a2-final-logs/`（不在源码 ZIP 内；下文逐项标注文件名）。
> 注意：Playwright 启动会清空 `test-results/`，故原始日志一律存仓库外该目录。

## 结论摘要

| 项 | 结果 |
|---|---|
| `npm test` 全量（核心+A+A2+E2E） | **连续两轮 0 失败**：核心 7/7、A 10/10、A2 16/16、E2E 20 通过 / 2 跳过 / 0 失败，EXIT_CODE=0 |
| 94 页 UX 巡检重跑 | 82 主跑 + 8（applicant,employee）+ 4（applicant）= **94 次访问全部 200**，77 截图；与 2026-12-22 对比无新增问题、原 20 问题无一实质修复（见 §2） |
| money.ts 接入 | 资金主路径已接入整数分；仍有 8 处遗漏（1 处在退款资金路径，见 §3） |
| CPF/Pix 加密 | 临时库全演练通过（幂等/查重拦截/盲索引唯一/轮换/恢复）；**代理草稿 JSON 明文残留确认存在**（§4） |
| 干净部署/备份/恢复/回滚 | 干净目录 npm ci→seed→迁移→build→冒烟、备份+校验+恢复演练、deploy-safe dry-run、失败回滚演练均通过；**发现 deploy-safe 快照使下一次 build 失败的 bug**（§5） |
| SQLite 并发 / PostgreSQL | 评估完成不执行（§6） |
| CSP 强制 | 本地宽版 CSP 切强制后 12 页 0 违规（外部资源未真实加载，见限定）；生产仍窄版强制+宽版 Report-Only（§7） |
| 源码 ZIP | `~/workspace/your_files/peiruman-source-a2-final-20261223.zip`，SHA256 见同目录 `.sha256` 侧车文件与交付回传（报告在包内，故包内不自含其哈希） |
| tsc | `npx tsc --noEmit --incremental false` exit=0 |

---

## 1. E2E 全量复跑（0 失败）

命令：`npm test`（`scripts/run-tests.mjs`：临时库 db push+seed+add-refund-fields+add-a2-constraints+encrypt-cpf-pix → build → 起服务 → core/stage-a/stage-a2 → Playwright desktop 1440 + mobile 390）。
日志：`peiruman-a2-final-logs/npm-test.log`（第二轮完整原始日志，EXIT_CODE=0）、`e2e-results-run1.json`（第一轮 Playwright JSON）。

- 第一轮：核心/A/A2 全 PASS（A2 16 通过），E2E `expected 20 / skipped 2 / unexpected 0 / flaky 0`。
  （第一轮控制台日志因存放在 `test-results/` 内被 Playwright 清空，故第二轮改存仓库外并完整留档；两轮结果一致。）
- 第二轮：`核心用例 7 通过 / A阶段用例 10 通过 / A2 用例 16 通过 / 20 passed / 2 skipped / EXIT_CODE=0`。

**2 个跳过原因**：均为桌面项目跳过「仅手机」用例，手机项目实际执行并通过——
`tests/e2e/agent-auth-nav.spec.ts:30` 手机底部五栏+抽屉（mobile 通过 13.5s）、
`tests/e2e/checkout-scroll.spec.ts:5` BUG-011 手机结账滚动（mobile 通过 8.9s）。
手机项目实际执行证据：第二轮日志 mobile 共 11 条全 ✓（含顾客注册、五栏、结账滚动、通知、盘点×2、冒烟、登录/退出×3）。

**手机注册 flaky 根因与修复**：注册成功后页面跳转销毁 `page.evaluate` 执行上下文，第二次裸 `evaluate` 偶发抛错。
修复（commit `4d96f7f` diff 可查）：第二次断言改 `waitForLoadState(networkidle)` 后同一
`expect.poll(...fetch /api/auth/me...).toBe("customer")`（20s 超时、失败返回 null 重试）。
**断言未放宽**：仍严格等于 `customer`，只是可重试；两轮 desktop+mobile 注册均通过，未再 flaky。

## 2. 94 页 UX 巡检重跑与对比

方法：临时库 seed+迁移+加密、现有生产 build 起服务（3100），
`UX_INSPECTION=1 npx playwright test ux-inspection --project=mobile` 主跑 82 访问（83 条含 _setup，1 passed 4.6m），
再 `UX_ONLY=applicant,employee` 8 访问、`UX_ONLY=applicant` 4 访问，合计 **94 访问**，与 2026-12-22 证据文件集同口径
（`ux-inspection/results.json` + `results-applicant,employee.json` + `results-applicant.json`，截图 77 张）。
日志：`ux-inspection-run2.log`、`ux-compare.txt`。环境限定同原报告：本地 seed 数据、Chromium 模拟，非真机非生产。

对比（主跑 82 页，旧=2026-12-22 备份 `results.json`，新=本次）：

| 指标 | 旧 | 新 | 判断 |
|---|---|---|---|
| 状态码 | 82×200 | 82×200 | 无变化 |
| 横向溢出 / 死链 / 空白页 | 0 / 0 / 0 | 0 / 0 / 0 | 无变化 |
| 破图页 | 2（证件图 404 + 二维码外链） | 2（同） | UX-003/004 未修 |
| 控制台错误页 / 水合错误页 / 401 页 | 41 / 18 / 35 | 41 / 18 / 35 | UX-001/002 未修（#425×17、#422×11、#418×6、#423×6、#419×1 计数全同） |
| <36px 小点击目标页 | 82/82 | 82/82 | UX-006 未修 |
| 无 label 输入框总数/单页最大 | 642 / 182 | 578 / 164 | 数字下降源于 seed 商品行数差异（后台商品页 182→164），非代码修复 |
| Emoji 总数/单页最大 | 1043 / 82 | 1001 / 82 | 同上，UX-013 未修 |
| 字号种类 / 按钮圆角 / 按钮底色 | 23 种 / 5 种 / 18 种 | 同 | UX-011/012 未修 |
| 后台葡语汉字残留 /admin、/admin/pedidos | 279 / 345 | 277 / 319 | UX-019 未修（行数差异） |
| 中位加载 | 1908ms | 1913ms | 本地值，不代表生产 |

**结论：问题增减 = 新增 0、修复 0。** UX-001~UX-020 全部仍在（A2 是安全补漏轮，未做 UX 整改，符合预期）；
逐页 diff 26 页仅 label/emoji 计数随 seed 数据浮动，无状态码/finalUrl/溢出变化。
另注：`/admin/marketing` SSR 仍抛 `TypeError: Invalid URL`（`LinkBuilder.tsx:20` 服务端 `origin=""` 时 `new URL("/")`），
客户端以 React #419 恢复、页面 200——属 UX-001 水合问题的一个具体根源，列 §9。
巡检脚本自身缺陷：员工身份创建已被激活链接流程拒绝（400 STAFF_PASSWORD_BY_ACTIVATION），
employee 4 页实际是未登录跳 `/conta`（旧主跑同），**员工角色 UX 未被自动化覆盖**，原报告的员工结论来自另行手工补跑。

首跑插曲（如实记录）：第一轮巡检中途服务进程退出，后 31 页 502（`ux-inspection-run.log`、`ux-results-crashed-run.json`），
当时并行跑加密演练争抢资源；单独重跑全程正常。未复现为稳定缺陷，但单实例服务进程退出即全站不可用，见 §6。

## 3. money.ts 接入清单核查

口径：`src/lib/money.ts` 整数分；`toCents` 字符串十进制解析、**half-up（half away from zero）**：
`2.675→268`、`1.005→101`（裸 `Math.round(1.005*100)/100=1.00`，差 1 分）、`-2.675→-268`。
演练日志 `money-drill.log`：11 项全过，含 Pix 2%（26.90→折扣 0.54、实付 26.36，与生产卡片一致）、
**部分退款拆分对账 120 组**（钱包/MP 按实付比例 `mulRate` 拆分，合计与退款总额最大差 1 分）、
佣金比例冲销不超原佣金、大额分精确。真实路径证据：stage-a2「部分退货：钱包按分退款、佣金比例冲销对账」、
「优惠一致性：总额按分勾稽」PASS。

已接入（grep 证据，文件:要点）：
- 报价/订单总额/优惠/Pix：`orderQuote.ts`（subtotal/活动/券/促销/Pix/上限裁剪/total 全 round2）、`coupons/validate`（percentOf）
- 佣金：`orders/route.ts`（`round2(commission)` 落库、团队佣金 mulRate；逐行累加为浮点、落库前统一 round2）、`funds.ts`（冻结/解冻/退款扣佣 mulRate+sumMoney）
- 退款：`returns/route.ts`（round2/sumMoney）、`admin/route.ts`（退款拆分 mulRate、提现核销 round2）
- 提现/钱包：`agent/route.ts`（round2+subMoney 余额）、`account/wallet`、`reservations.ts`（钱包/礼品卡扣减恢复 round2）、`growth.ts`（草稿/礼品卡）
- 发票：`invoice.ts`（money=round2，行合计/运费/折扣/总额）
- 汇总导出：`account/summary|export|orders/[code]`、`admin/withdrawals-export`、`agent/route.ts` 部分

遗漏（未接入 money.ts，风险分级）：
1. **`src/lib/payment.ts:184` 退款金额裸 `Math.round(amount*100)/100`**——资金路径，1.005 类金额差 1 分可能与订单侧 round2 不一致。**中风险，建议优先改。**
2. `src/lib/freight.ts:45` 运费本地 r2 裸实现——进订单总额，口径与 money 不一致时差 1 分。中低。
3. `src/lib/activity.ts:32` 活动折扣本地 r2；`src/app/api/admin/bulk-price/route.ts:12` 本地 round2（改价落库）；`src/app/api/agent/route.ts:123` 代理批量改价裸 Math.round。低-中（价格落库差 1 分）。
4. `src/lib/tax.ts:15` 估算税裸 Math.round 且 gross/refund 浮点 reduce——报表口径。低。
5. `src/lib/financeReport.ts` 利润/汇总全浮点累加（sales/cost/commission/profit）——报表与对账汇总差分风险。低-中。
6. `src/app/admin/devolucoes/page.tsx:68` 佣金冲销**预估展示**裸 Math.round——展示与实际扣佣可能差 1 分。低。
7. `src/app/produto/[slug]/BuyBox.tsx:82` 规格价展示裸 Math.round——展示价与报价 round2 可能差 1 分。低。
8. 代理售价/促销价/规格价写入未 round2（如 `agent/route.ts` listing.add/promoPrice/variantPrice 直接 parseFloat 落库）——非整分价进报价后由 orderQuote round2 兜底。低。

**长期 Decimal 方案（不执行）**：现状 Float 列 **67 个 / 29 模型**（Order 9、Product 11、ProductVariant 6、
ReturnRequest 3、FreightTemplate 3、Promotion 3、AgentLevelConfig 3 等；含佣金率/尺寸/faceScore 等非金额 Float 约 8 个，
金额列约 59 个）。Prisma Decimal 在 SQLite 不受支持，必须先切 PostgreSQL（§6）。
建议路径：切 PG 后分表 `Float→Decimal(12,2)`（金额）/ `Decimal(6,4)`（费率），或先加 `*Cents Int` 双写：
① 加列+回填（toCents 口径）→ ② 双写+每日对账校验（Float 与 Cents 差>0 报警）→ ③ 切读 Cents → ④ 删 Float 列。
回滚：切读前任意点可回 Float 读；删列后靠备份恢复。工作量：双写改造约 15 个写点文件 + 对账脚本，2-4 天含回归；
Decimal 全改另加数百处算术/序列化改造，不建议与 PG 切换同批。

## 4. CPF/Pix 加密演练（仅临时库）

日志 `crypto-drill.log`。临时库造明文行（User/AgentProfile/Order/Withdrawal/CustomerWithdrawal 共 8 个敏感字段 + 草稿 JSON）：
- `add-a2-constraints.js` 两跑幂等（唯一索引 paymentId/User 盲索引/三幂等键就绪）。
- 重复 CPF 用户存在时 `encrypt-cpf-pix.js` **exit=1 且未写任何数据**（一证多号拦截）。
- 删除重复后加密：8 字段全 `enc:v1:` 密文 + 64hex 盲索引，解密与原文一致（证件归一化为纯数字；Pix 电话归一化 +55）；
  重跑新加密 0、跳过 8，幂等。
- 盲索引唯一性：插入相同 `documentBlindIndex` 被 DB 拒绝（P2002）。
- 明文残留扫描：5 表敏感列明文 **0**；**`AgentProfile.applicationDraftJson` 含 CPF 明文——确认残留**：
  `src/app/api/agent/route.ts:37` 草稿写入 `document` 纯数字（注释却写「非证件字段」），
  `encrypt-cpf-pix.js` 不清理草稿，提交实名后才置 null（:411）。草稿期证件号明文落库，列 §9。
- 密钥轮换：`rotate-field-keys.js --self-test` OK；AUTH 旧→新轮换 8 字段，新密钥解密全对、旧密钥全失败、
  盲索引重算、新密钥下加密脚本重跑幂等。恢复演练：轮换前备份副本恢复后旧密钥解密全对。
- 提现兼容：Withdrawal.pixKey 解密=原文；且 `npm test` 临时库先加密后跑全链路，代理提现申请+审核核销 PASS
  （`agent/route.ts:350` 解密读 Pix 核对、:371 快照双写）。
未测：生产存量数据加密（未部署）、证件图片/SiteSetting 密钥轮换的真实存量（演练库无此类行，脚本含该范围但未被本演练覆盖）。

## 5. 安全部署 / 备份 / 恢复 / 回滚演练

日志 `clean-deploy-drill2.log`、`rollback-drill.log`（首轮因 /tmp tmpfs 仅 512M 满盘失败，改 workspace 干净目录重跑，
日志 `clean-deploy-drill.log` 如实保留）。
- 干净目录（rsync 排除 .git/node_modules/.next/.env/*.db/test-results/ux-inspection/backups）→
  `npm ci`（128 包，exit 0）→ .env 演练值 → prisma generate/db push/seed（exit 0）→
  add-refund-fields/add-a2-constraints/encrypt-cpf-pix（exit 0）→ `npm run build`（exit 0）→
  启动冒烟：health `{"ok":true,"db":"up"}`，`/`、`/produtos`、`/parceiros`、`/conta?tab=login` 全 200。
- 备份：`backup.mjs` VACUUM INTO + SHA256 清单，`verify-backup.mjs` integrity ok + 7 核心表行数，
  `restore-drill.mjs` ok（checked 2 文件）。
- `deploy-safe.sh --dry-run` exit 0，计划完整。
- 回滚演练：干净副本注入必失败迁移 + `SKIP_RESTART=1` 实跑 deploy-safe：DB 快照校验→.next 快照→迁移失败→
  自动回滚恢复旧 .next（标记文件验证）、DB 默认不回滚、deploy-state.txt 记 `result=rolled-back`、exit 1。**回滚链路实证通过。**
- **发现 bug（§9-1）**：deploy-safe 把 .next 快照放在应用目录 `backups/deploy-*/next-prev`，
  `tsconfig.json` include `**/*.ts` 且 exclude 无 `backups`，下一次 `npm run build` 类型检查扫到
  `backups/.../next-prev/types/**/*.ts` 而**构建失败**（实证 `csp-build.log`）。即生产用 deploy-safe 部署一次后，
  第二次部署 build 必失败并触发回滚（站点不倒但无法再部署）。`.next.rollback-tmp` 同理。
  修复建议（未擅改）：tsconfig exclude 加 `backups`/`.next.rollback-tmp`/`ux-inspection`/`prototypes`，
  或快照移出应用目录。**部署 A2 前应先修此项并回归。**
- deploy-safe 默认 MIGRATIONS 缺 A2 两支（`add-a2-constraints.js`、`encrypt-cpf-pix.js`），
  默认值仍是 A 阶段三支；部署时须显式 `MIGRATIONS="add-refund-fields.js add-staff-activation.js encrypt-sensitive-fields.js add-a2-constraints.js encrypt-cpf-pix.js"` 或改默认值（§9-2）。
- 未验证：生产 VPS 真实部署/PM2 重启/健康检查、ROLLBACK_DB=1 路径。手册：`DEPLOY-RECOVERY-2026-12-23.md`。

## 6. SQLite 并发评估 + PostgreSQL 迁移评估（不执行）

现状：`src/lib/db.ts` SQLite 强制 `connection_limit=1` 单连接串行写（防 database is locked）；
**未设 WAL / busy_timeout**（grep 无 journal_mode 设置，默认 delete 日志模式，读写互斥）；
PM2 单实例 fork（限流内存态 + 单连接共同约束，见 DEPLOY-RECOVERY）。
并发证据（stage-a，临时库）：同 clientRequestId 三连击只建一单、抢最后 1 件只成一单、
并发双退只退一次、提现并发不超额——靠条件更新/状态抢占/事务串行化，正确性已证；
但吞吐上限 = 单连接串行，写事务排队，促销并发下单延迟与超时风险未做压测（性能冒烟仅并发 20 读，p95 宽松阈值）。
评估：当前量级（单店+代理起步）可维持；开启 WAL 可改善读写并发（需评估备份 VACUUM INTO 兼容与 -wal 文件处理），
列为可选优化未擅改。进程单点：服务进程退出即全站不可用（§2 首跑插曲），靠 PM2 自动重启兜底，生产未核。

PostgreSQL 迁移评估：schema 已预留注释（provider 改 postgresql 后 db push）；
兼容点：SQLite 专有 raw SQL（`add-a2-constraints.js` 的 sqlite_master/PRAGMA/部分唯一索引语法需改 PG 方言；
backup.mjs/verify 需换 pg_dump；`connection_limit=1` 逻辑对 PG 不生效需连接池参数）；
数据搬运：pgloader 或导出导入 + 序列/自增核对（本库 cuid 主键为主，风险低）；
停机：低峰窗口全量搬运预计 1-3 小时（含校验），或双写增量做到分钟级但复杂度高；
工作量：脚本方言改造+备份链路+全量回归（npm test 指向 PG）约 2-4 天。
建议时机：Decimal 迁移（§3）或并发写成为瓶颈时一并做；A2 部署不捆绑此迁移。

## 7. CSP 强制测试 + 生产只读更新

本地强制演练（干净副本改 next.config.js：宽版 CSP 由 Report-Only 改为 `Content-Security-Policy` 强制，仓库未改）：
build exit 0，响应头确认为宽版强制（无 Report-Only），Chromium 访问 12 页
（游客 /、/produtos、商品详情、/parceiros、/carrinho、登录页；管理员登录后 /admin、/admin/marketing、/admin/produtos；
代理登录后 /agent、/agent/materiais、/agent/carteira）**CSP 违规 0、登录链路正常、页面非空白**。
日志 `csp-enforce-drill3.log`（前两轮因旧进程未杀/快照 build 失败作废，如实保留）。
限定：沙箱无外网，GTM/像素/MP SDK/Shopee 图/二维码等外部资源被代理以 204 应答、**未真实加载**；
且策略仍含 `'unsafe-inline' 'unsafe-eval'`。故结论仅为「本站资源在宽版强制下不被阻断」，
生产切换仍须 Report-Only 观察期 + 支付/像素/WhatsApp 真实冒烟，不得据此直接切生产。

生产只读复核（2026-12-23 05:03 UTC，`prod-readonly-recheck.log`）：与 `A2-PROD-READONLY-2026-12-23.md` 一致无变化——
首页 200、health ok、http 301→https、`/.env` 404；安全头齐；**窄版 CSP 强制 + 宽版 Report-Only 未切**；
`Server: nginx/1.24.0` 版本外露、`x-pathname` 外露仍在。未登录、未改配置。

## 8. 源码 ZIP / Git / 异地备份待授权

- ZIP：`~/workspace/your_files/peiruman-source-a2-final-20261223.zip`（顶层目录 `peiruman-mall/`），
  SHA256 见 `peiruman-source-a2-final-20261223.zip.sha256` 与交付回传。
  口径：含 src/prisma（无 dev.db）/public（无 uploads）/scripts/tests/deploy/prototypes（含 B0 V2 原型与截图）/
  根目录全部 *.md（含本报告与 B0-V2 计划）/package.json+lock/next.config.js/tsconfig/tailwind/postcss/
  playwright.config/next-env.d.ts/**.env.example/.github**（上一包缺此二者，本次补入，.env.example 仅占位键名）。
  排除：.git、node_modules、.next、.env、*.db*、test-results、ux-inspection 大文件、backups、logs、tsconfig.tsbuildinfo。
  打包后校验：无 .env/*.db/node_modules 条目（校验结果见交付回传）。
- Git：HEAD `4d96f7f` = tag `stage-a2-complete-20261223`；工作区改动仅未跟踪文件：
  `B0-V2-PLAN-PROTOTYPE-2026-12-23.md`、`prototypes/admin-b-prototype-v2.html`、`prototypes/screenshots-v2/`、
  `ux-inspection/`（巡检证据，未入库），及本报告（未提交）。**本轮未改任何已跟踪业务代码，未 commit/tag**（等业主/B 阶段安排）。
  注：B1 后台优化已获授权并行启动，本包为 A2 收尾时点快照，不含 B1 后续改动。
- 测试原始日志：`~/workspace/peiruman-a2-final-logs/`（npm-test.log、ux-inspection-run2.log、ux-compare.txt、
  crypto-drill.log、money-drill.log、clean-deploy-drill2.log、rollback-drill.log、csp-enforce-drill3.log、
  prod-readonly-recheck.log 及演练脚本）。干净演练副本 `clean-drill/`（836M，含演练 .env 假值）验收后可删。
- 部署恢复手册：`DEPLOY-RECOVERY-2026-12-23.md` + `BACKUP-RESTORE-2026-12-22.md` + `OFFSITE-BACKUP-2026-12-23.md`。
- R2 异地备份（`OFFSITE-BACKUP-SELECTION-2026-12-23.md`）：推荐 Cloudflare R2，10GB 免费额内 $0，
  20/50/100GB 约 $0.15/$0.60/$1.35 每月（涨价后 $0.19/$0.74/$1.67），出口免费；备选 B2 更便宜。
  **待业主授权清单**：①选 R2/B2/AWS 圣保罗 ②绑卡账号与月预算上限（建议 $5 报警）③age 私钥保管方式
  ④保留策略日14/周8/月12 确认 ⑤Hostinger 每日备份是否另购。授权前不开通、不绑卡、不上传。

## 9. 遗漏 / 明确 bug 清单（只报告，未擅改）

1. **[部署阻断] deploy-safe .next 快照在应用目录内 + tsconfig 未排除 backups → 第二次 build 必失败**（§5 实证）。部署 A2 前先修。
2. **[部署] deploy-safe 默认 MIGRATIONS 缺 A2 两支脚本**（add-a2-constraints/encrypt-cpf-pix），默认部署会漏加密迁移。
3. **[隐私] 代理申请草稿 JSON 明文存 CPF/CNPJ**（agent/route.ts:37），加密迁移不清理；建议草稿不存证件号或加密存储+迁移清理存量。
4. **[资金] payment.ts:184 退款金额裸 Math.round**，与 money.round2 差 1 分风险（§3-1）；另 7 处低风险遗漏见 §3。
5. **[UX-001 根源] /admin/marketing LinkBuilder SSR `new URL("/")` 抛错**，靠客户端恢复；建议 origin 兜底常量。
6. **[测试] UX 巡检员工身份创建已失效**（激活链接流程），employee 页实为未登录态，员工角色无自动化 UX 覆盖。
7. 生产公开面：nginx 版本号、`x-pathname` 外露；宽版 CSP 未切强制（观察期未核报告收集端点）。

## 10. 未完成 / 待授权（不得虚假标记）

- 未部署生产：A/A2 代码、加密迁移、约束迁移均未上生产；部署须业主确认 + 先修 §9-1/2 + 低峰执行 deploy-safe + 员工激活链接重发。
- 真实资金未测：MP 真实收款/退款到账、Pix 提现到账、真实代理分佣、NF-e 真实开票、结账页 Pix 2% 实收。
- 真机未测：iOS/Android 真机、键盘弹起、安全区；生产性能未测。
- VPS 内部加固未核：ufw/3000 端口/.env 与 DB 权限/fail2ban/SSH/密钥已配/演示账号/Cloudflare 回源/真实证书到期/cookie 属性（清单见 A2-PROD-READONLY §6）。
- 异地备份未开通（待授权 §8）；Float→Decimal、PostgreSQL 迁移未执行（评估 §3/§6）；CSP 生产强制未切（§7）。
- 人脸活体服务商未接入（人工审核明示）；WhatsApp/Instagram/TikTok/Google Ads 等外部集成状态不在本验收范围。
- UX-001~020 未整改（B 阶段范围）。

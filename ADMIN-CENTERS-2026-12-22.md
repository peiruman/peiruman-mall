# PEIRUMAN 商城总管理后台 · 十个管理中心对照表（2026-12-22）

菜单已按十个中心分组（中文），员工子账号按权限点过滤；新页面均有服务端权限守卫。
无 DB 结构变更，不需要 `prisma db push`。

## 紧急 bug：/admin 跳转 localhost:3000（已修）
- 根因：middleware 未登录跳转用 `req.nextUrl.clone()` 拼绝对 URL，nginx 反代未透传 Host 时 host 为 localhost:3000；且 Next 会把 Location 改写成请求 Host，绝对 URL 方案不可靠。
- 修复：`src/middleware.ts` 登录/角色跳转改相对路径 HTML 跳转（meta refresh + JS `location.replace("/conta?next=/admin")`），与反代 Host 配置无关；CSRF 同源校验改优先 `X-Forwarded-Host` 并认主站域名；子域名识别用转发 Host；生产环境 localhost 兜底链接（营销/海报/feed/邮件）改正式域名；`deploy/nginx.conf.example` 补 `X-Forwarded-Host`。
- 本地冒烟（Host: localhost:3000 模拟反代）：`/admin` 返回相对跳转 `/conta?next=%2Fadmin`，`/agent` 返回 `/conta?tab=login&next=%2Fagent`，首页 200。登录页 next 参数已校验相对路径，登录后回 /admin。
- 部署后核查：未登录打开 https://peiruman.com.br/admin 应跳到本站 /conta 登录页（不再 localhost）；建议同时按 deploy/nginx.conf.example 给 nginx 补 `proxy_set_header Host $host;` 与 `X-Forwarded-Host/Proto`。

## 1 运营数据（入口 /admin，利润仅 finance 权限可见）
- 已有：数据卡（可点进筛选）、7 天柱图、最近订单。
- 已补：今日/本月营业额、本月利润、代理销售额累计+占比、自营销售额、客单价；近 30 天双层趋势（销售额+订单量，点柱进当日订单）；利润口径注明：已付款总额（折扣后含运费）− 商品成本（SKU 成本优先，0 视为无成本数据并显示覆盖率）− 代理佣金（不含已冲回）；未扣 MP 手续费/实际运费/税费，页面明示。共用 `src/lib/financeReport.ts`。

## 2 商品管理（/admin/produtos、/admin/precos、/admin/categorias）
- 已有：SKU/成本/零售/供货（青铜银金）/限价、批量上下架+删除、CSV 导出、两级类目排序启停。
- 已补：批量改价（勾选商品，零售/供货 × 百分比/固定额，同步全部启用 SKU 与等级供货价，事务、结果≤0 整批拒绝、审计日志，`POST /api/admin/bulk-price`，products 权限）；修 precos 页保存清零成本价 bug。
- 受限：批量改价不调划线价与限价（保留商家单独设定）。

## 3 订单管理（/admin/pedidos、/admin/devolucoes、/admin/frete）
- 已有：开票→打单→发货流水线、批量操作、物流商/单号查重/轨迹、取消/退款/退货售后全流程。
- 已补：待付款/已取消/已退款阶段标签；来源（自营/代理）、支付状态、支付方式筛选+计数；未支付徽标；订单详情售后单状态链接；页头退货售后入口。

## 4 代理管理（/admin/agentes、/agent 预览）
- 已有：注册/实名/人脸/域名审核、批量审核、手动创建、导出、等级快捷佣金。
- 已补：业绩汇总（累计/本月销售额+订单数、佣金拆分、查看该代理订单深链）；店铺/三级域名/自有域名链接；停用/重新启用；佣金比例任意编辑（0–25%）+等级；冻结/解冻/封禁（必填原因，写处罚日志+通知）。`POST /api/admin/agent-admin`，agents 权限+审计。

## 5 财务管理（/admin/financeiro、/admin/relatorios、/admin/pagamentos、/admin/fiscal）
- 已有：佣金/代理+买家 Pix 提现批量审核打款、冻结资金、NF-e、渠道/代理排行/结算对账、税务月报、MP 凭据绑定。
- 已补：收款对账 `/admin/relatorios#conciliacao`（本地对账视图+差异自动标记：已发货未付/已付已取消/无 paymentId/DEMO ID/迟到付款/退款不一致；在线核对单笔/批量 20 笔调 MP，沿用现有同步/冻结逻辑；MP 未配凭据按钮禁用并标注）；利润报表 `#lucro`（近 30 天图+近 12 月表+成本覆盖率警告，`GET /api/admin/finance-report` 按日/月 CSV 导出，BOM+分号+防公式注入）；佣金汇总改全量统计+待结算/可提现/已提现/已冲回卡片。
- 受限：Order 无 paidAt，归期以 createdAt+状态为准（页面标注）；MP 在线对账需部署后真实凭据实测一笔。

## 6 仓库管理（/admin/estoque）
- 已有：SKU 库存表、低/缺货筛选、批量调库存、流水、预警线。
- 已补：入库/出库/盘点（实盘数→差额，流水 reason=stocktake 记账面→实盘）/预警线编辑，`POST /api/admin/warehouse`（products 权限、事务防并发、整数非负校验、审计）；锁定量可见（待支付预留聚合，口径注明 stock=可用、账面=可用+锁定）；低库存预警清单逐项成链+汇总卡；流水按入库/出库/盘点/锁定/释放/回补筛选+搜索。
- 受限：单规格商品预警线固定 10 不可改；停用 SKU 不在此操作。

## 7 营销管理（/admin/cupons、/admin/promocoes、/admin/marketing、/admin/materiais、/admin/crescimento）
- 已有：优惠券、活动/代理券审核/节日库、素材库、弃购/草稿/礼品卡/分群/自动化、渠道绑定/分享包/排期。
- 已补：推广链接生成器（落地页+代理 `?loja=` 归因+UTM，复制/预览）；流量统计汇总（渠道点击/订单/转化率/销售额+近 30 天点击图，LinkClick+订单来源）；GA 状态标注（已配显示 ID 引导去 GA，未配明示只有站内统计）；优惠券已用次数/上限/审核状态。

## 8 内容管理（/admin/homepage、/admin/parceiros、/admin/real-life、/admin/categorias）
- 已有：首页模块排序/隐藏、专题顺序、代理介绍页后台、真人实拍审核、导航类目排序隐藏、素材库。
- 已补：首页装修顶部「广告位（海报位）说明与入口」（hero 主海报/banner 活动横幅即广告位，显示数量与新增/编辑/排序/隐藏位置，链到落地页/实拍墙/类目）。

## 9 客户管理（/admin/clientes、/admin/avaliacoes）
- 已有：客户聚合列表、复购徽标、搜索、WhatsApp、CSV 导出、评价管理。
- 已补：筛选（全部/复购≥2 单/代理来源/自营/各渠道）；复购率、注册会员数、会员徽标；客户来源列（按首单 channel+agentSlug 推导并明示推导值）；弃购待挽回统计卡+链接增长工具挽回列表。

## 10 系统管理（/admin/alertas、/admin/notificacoes、/admin/sistema、/admin/logs、/admin/risco、/admin/conformidade、/admin/dominio、/admin/configuracoes、/admin/conta）
- 已有：员工子账号/权限、通知中心（顶栏铃铛角标）、风控、合规、域名、系统设置/上线清单、账号安全（含 TOTP）。
- 已补：异常预警汇总 `/admin/alertas`（支付失败/待支付超时/迟到付款、低库存、提现待审/待打款、退款退货待审、代理/实名/Pix/域名待审、系统健康、备份状态、风控/邮件失败；按权限过滤，无权限不显示数量；卡片点进业务页）；操作日志独立页 `/admin/logs`（system 权限，关键词/动作/操作人/日期筛选分页只读）；备份真实状态（只读探查 backups/ 最近备份+校验，超 48h 报警，手动备份给服务器命令，网页不执行命令防注入）；上线清单备份项改动态状态。
- 受限：异地备份无法探查需人工确认（UI 标注）；本地旧备份会显示过期，VPS 以服务器实际为准。

## 验证
- `npx tsc --noEmit` 通过；`npm run build` 通过（本地 .env 占位 AUTH_SECRET 时需临时强密钥构建，线上 .env 已是正式配置）。
- 本地冒烟：未登录 /admin、/agent 相对跳转正确（见上），首页 200。
- 未测：真实 MP 对账、真机后台渲染、登录后各中心实操（部署后核查）。

## 部署后核查
1. 未登录 /admin 跳本站 /conta（非 localhost），登录后回 /admin，菜单十组显示。
2. 仓库入库/盘点各做一笔看流水；批量改价小范围试；对账页在线核对一笔。
3. 异常预警/操作日志打开正常；员工子账号只看权限内菜单。
4. nginx 补 Host/X-Forwarded-Host/Proto 头（见 deploy/nginx.conf.example）。

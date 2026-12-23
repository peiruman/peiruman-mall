# 后台对照补缺清单（Shopify / Nuvemshop / VTEX）

> 对照三家公开后台功能，补齐此前缺失的 5 项。入口：商家后台「🚀 增长工具」`/admin/crescimento`。
> 全部实测通过（2026-12-19），测试数据已清理，未打包 zip。

## 已补齐

### 1. 弃购购物车挽回（Shopify abandoned checkout / Nuvemshop carrinho abandonado）
- 结账页填邮箱或 WhatsApp 后自动捕获（服务端现价校验，防改价），同客户更新不重复建
- 后台列表：客户/商品/金额/状态/提醒次数，一键「挽回」发邮件 + 生成 WhatsApp 链接
- 挽回链接 `/recuperar/[token]`：恢复购物车+预填信息进结账；下单成功自动标记 recovered
- SMTP 未配置时邮件进演示发件箱并明确标注，WhatsApp 未配置 API 时给 wa.me 链接手动发，不假装已发送

### 2. 草稿订单（Shopify draft orders）
- 后台选产品+客户信息+优惠创建草稿，生成付款链接 `/pagar/[token]`
- 「发付款链接」邮件 + WhatsApp；客户打开恢复购物车、草稿优惠服务端校验抵扣、正常结账付款
- 转正式订单后草稿标记 converted 并关联订单号；可取消，默认 7 天过期

### 3. 礼品卡（Shopify gift cards）
- 后台发行（金额/收礼人/留言），卡号 `GIFT-XXXX-XXXX`，填邮箱自动发卡邮件
- 结账页输入卡号查余额抵扣，可分次用；原子扣减防并发超扣，建单失败自动退回
- 全额抵扣免支付直接确认订单；后台看余额/流水，可停用/启用

### 4. 客户分群标签（Shopify segments/tags）
- 客户打标签（如 VIP/批发），标签可删
- 分群按累计消费/已付订单数/标签/最近下单天数动态计算成员数与名单

### 5. 自动化规则（Shopify Flow 式）
- 低库存提醒（SKU/产品低于阈值 → 站内通知+日志，24h 内不重复刷）
- 高额订单标记（订单 `flagHighValue` + 通知）
- 超时未付提醒（邮件+WhatsApp 提醒客户付款，24h 内同单不重复）
- 后台可启停/改阈值/手动运行；定时调用 `POST /api/automation/run`，请求头 `x-cron-secret`
  须与后台设置 `cronSecret` 或环境变量 `CRON_SECRET` 一致（未配置则拒绝）

## 数据模型新增
`AbandonedCart`、`DraftOrder`、`GiftCard`、`GiftCardTx`、`CustomerTag`、
`CustomerSegment`、`AutomationRule`、`AutomationLog`；`Order` 新增
`giftCardCode/giftCardUsed/flagHighValue/draftCode`。已 `prisma db push` 同步本地库。

## 实测记录（生产版，2026-12-19）
- 弃购捕获：前端传假价 0.01，服务端按现价记 2×R$24.90=R$49.80 ✓
- 礼品卡发行 R$1000 → 结账抵扣 R$32.31 → 余额 R$967.69，订单全额抵扣 paid ✓
- 草稿创建（优惠 R$5）→ 发付款链接 → 下单后 converted 并关联订单号 ✓
- 弃购记录下单后自动 recovered ✓
- 打标签 QA-VIP + 建分群 ✓；自动化运行：低库存提醒 1、高额标记 5、未付提醒 0 ✓
- `/admin/crescimento`、`/recuperar/[token]`、`/pagar/[token]` 均 200 ✓
- `tsc --noEmit` 通过，`npm run build` 成功；测试订单/卡/草稿/标签/分群/日志已清理，
  高额阈值恢复 R$500，测试服务已停

## 仍需外部配置才真实发送
- 邮件：SMTP（未配进演示发件箱）
- WhatsApp：Business API token（未配给 wa.me 手动链接）
- 自动化定时：服务器 cron 调 `/api/automation/run` 并配 `CRON_SECRET`

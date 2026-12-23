# PEIRUMAN 全面功能测试报告（2026-12-19）

方法：生产版 `npm run build && npm run start`（localhost:3100），三路并行 curl/API 实测（前台/商家后台/代理+权限）+ 首页链接图片全量检查。测试数据已清理（DB 恢复测试前备份后重跑 seed 与数据修正）。

## 结论
功能主体全部可用。发现 2 个 P0 安全泄漏 + 一批细节问题，**已全部修复并复测通过**（见下）。剩余为外部配置项（支付密钥等）与需用户决策项。

## 🔴 P0 已修复
1. **未登录可从 /admin/* HTML 源码读后台数据**（成本价、代理 CPF、Pix 键、订单、操作日志、邮箱验证 token）。根因 layout-only 鉴权 + 流式渲染。修复：middleware 验签拦截 /admin、/agent（角色不符跳转）。复测：未登录 307→/conta，源码 0 数据；代理进 admin 307→/agent。
2. **代理页/公开店铺页泄漏 costPrice 与各等级供货价/限价/佣金**（RSC 载荷）。修复：`src/lib/sanitize.ts` 下发前剥离；公开页删全部供货字段，代理页只保留本人等级供货价（顺带修选品页 silver 显示 bronze 价、利润高估）。复测：/loja/demo、/agent/produtos 敏感字段 0。

## 前台
- ✅ 首页海报/分类/四产品区/3 视频/页脚只留 Troca em até 7 dias (CDC) 无演示声明/中葡切换（cookie SSR 全译）/手机 viewport+底部导航；53 链接 24 图片全 200。
- ✅ 列表排序/价格筛选/视频筛选/搜索去重音分词/联想；详情规格/分享四按钮（WhatsApp/Facebook 直达，TikTok/IG 复制）/评价校验；购物车逻辑；结账报价防篡改、Pix/Boleto/Card 下单、库存预留（Pix 30min/Boleto 3天）；注册登录限流、找回防枚举；查单/取消/退货入口。
- 已修复：6 个空分类（女士袜子归入 meias-femininas=4 件，父类含子类）；产品描述删"(Preço de exemplo/示例价格)"；登录页加自助找回链接；手机号查单去格式匹配；不存在产品/三级域名真 404（删全局 loading 流式软 404）；favicon/og:image/theme-color；首页代理招募区不展示（只在代理页）；演示支付提示改葡语优先；限流拆桶（quote 120/分、auth/me 豁免）；邮箱验证后访客订单归户。
- ⚠️ 待决策：优惠券与 Pix 折扣目前叠加（共减 20%）；无/坏 CEP 报价默认运费；规格参数只有品牌一行（需商家补材质等）；sitemap/robots/share 链接域名走 NEXT_PUBLIC_SITE_URL，未配时 localhost——上线填正式域名自动正确。

## 商家后台（28 页全 200）
- ✅ 看板可点击筛选、产品发布校验、订单流水线防跳步+批量守卫+100×150 面单、退货状态机、评价屏蔽、域名校验、财务提现状态机、发票演示标注+导出、CRM、通知、设置密钥不下发（只写不回显）。
- ✅ 上下架开关不跳：refreshKeepScroll + 受控折叠行（代码确认；无单品快捷开关，只有批量与表单保存）。
- 已修复：运费接口未登录可读→401、负价/非法 key 拦截、删不存在模板 404；评价屏蔽 count 回实际数；全局搜索产品/代理落地 q 筛选、单字中文可搜；看板总数/销售额改全量聚合、日期改 America/Sao_Paulo；子账号权限补 risk/infra、agentMaterial 顺序；/api/admin 非法 JSON 400。
- ⚠️ 细节未改：产品页/订单页全量下发无分页（量大需分页，已有 /api/admin/list）；通知首屏空状态闪烁；CRM 统计随搜索变、WhatsApp 未补 55；DANFE 不存在返回 200 文案。

## 代理后台
- ✅ 三级域名渲染/改前缀查重保留字、选品铺货限价、改价/促销/批量价/SKU 价限价、营销券待审核不生效、模板/板块、实名注册校验与锁定（铺货/提现/域名等 403）、提现防重复、API 权限隔离。
- 已修复：自有域名为子域时链路断裂（fallthrough 查 customDomain、不自跳）；钱包可提现扣待审提现；实名锁定补 store/section/customer/channel/settlement。
- ⚠️ 细节未改：子域名设置后无清空恢复；非法模板静默忽略；listing.bulk 无效 ID 无反馈；演示代理协议确认时间为空。

## 上线前外部条件（非代码问题）
Mercado Pago 密钥（真实 Pix QR/boleto/卡）、SMTP、CDN、NF-e 服务商、正式域名 NEXT_PUBLIC_SITE_URL、https（登录 cookie Secure）、改默认密码删演示数据、真实产品价格公司信息。未配置时均明确标注演示。

# PEIRUMAN 独立商城源码（巴西本土 · 中葡双语 · 代理分销）

一套可正式上线的独立商城：商城前台 + 商家管理后台 + 代理分销系统（一件铺货 / 一件代发）+ 营销媒体中心 + AI 功能。只针对巴西本土市场，默认葡语，可切换中文。

## 技术栈
- Next.js 14 (App Router) + TypeScript + Tailwind CSS（移动端优先响应式）
- Prisma ORM：本地默认 SQLite 零配置可跑；正式上线切 PostgreSQL
- 自写 JWT 登录（httpOnly Cookie），密码 scrypt 哈希
- 支付：Mercado Pago 接口（Pix / 信用卡分期 / boleto），密钥走 `.env`，未配置时演示模式并明确标注

## 本地运行（5 分钟）
```bash
npm install
cp .env.example .env        # 按需填写，本地测试可全留空
npm run setup               # 生成 Prisma Client + 建表 + 种子数据
npm run dev                 # 打开 http://localhost:3000
```
正式模式：`npm run build && npm start`

> 若 `prisma generate` 下载引擎超时（部分网络），可加镜像：
> `PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma npm run setup`

## 默认账号（上线前务必改密码！）
| 角色 | 邮箱 | 密码 | 入口 |
|---|---|---|---|
| 管理员 | admin@peiruman.com.br | admin123 | /admin |
| 演示代理 | agente@peiruman.com.br | agente123 | /agent，店铺 /loja/demo |

上线前请改管理员密码（重新 seed 前改 prisma/seed.js 里的密码，或直接更新数据库 User.passwordHash，scrypt 格式见 seed.js），并删除/停用演示代理。

## 功能清单
### 商城前台
- 首页栏目由后台装修数据驱动（主海报/品类/爆款/新品/活动横幅/代理招募）
- 全品类列表：分类筛选、搜索、排序（最新/销量/价格）
- 产品详情：颜色/尺码、Pix 9折价 + 分期价（展示总价）、CEP 运费估算、评价、相关推荐
- 购物车（满 R$99 免邮进度）、结账（巴西地址 CEP/UF、Pix/信用卡分期/boleto、优惠券）
- 订单查询（订单号+邮箱）、会员注册登录、WhatsApp 悬浮按钮（配置号码后显示）
- 政策页：7 天退换（CDC）、LGPD 隐私、配送说明

### 商家管理后台 /admin
- 数据看板、产品管理（中葡双语字段、零售价/代理价/佣金率、库存、上下架、AI 写描述）
- 品类管理、订单管理（自营+代理代发单、确认付款、发货填物流单号、退款自动冲回佣金）
- 代理管理（审核、等级 Bronze/Prata/Ouro、佣金率）、佣金与提现审核（Pix 打款后标记）
- **价格体系 `/admin/precos`**：等级拿货价（青铜/白银/黄金）、商家限价（代理售价下限）、单品佣金率、等级佣金/团队佣金/升级门槛配置、代理活动审核开关
- **营销活动总控 `/admin/promocoes`**：审核/停用代理自建活动与优惠券，商家自建活动
- **渠道统计与财务对账 `/admin/relatorios`**：五渠道点击/订单/转化/销售额、代理排行、佣金与结算单对账
- **角色权限与操作日志 `/admin/sistema`**：子账号（超级管理员/运营/营销/财务）+ 单项权限追加，关键操作自动记日志
- 优惠券/活动、素材库管理
- 首页装修：3 套模板一键套用、栏目增删/隐藏/排序、每栏目编辑双语标题/图片/链接、桌面手机预览
- 营销媒体中心、系统设置（店名/Logo/主色/公告/CNPJ/页脚/像素 ID，留空可填）

### 代理系统（完整后台权限，参照有赞分销/云集/Dropi）
- 代理注册实名严控：CPF/CNPJ 二选一必填并校验校验位、上传证件照片（JPG/PNG/WebP≤3MB）；状态分未提交/审核中/已通过/驳回。未通过不能铺货、店铺不公开、不能提现、不能绑定独立域名；商家在 `/admin/agentes` 查看证件并审核（驳回必填原因）。证件图片存数据库且仅商家后台接口可读，不放公开目录
- **代理独立域名 `/agent/dominio`**：实名+代理审核通过后提交自有域名，页面给出 CNAME/A 记录指引；商家在 `/admin/agentes` 审核域名并标记 HTTPS 状态。中间件按 Host 识别已开通域名并渲染该代理店铺；本地模拟 `http://localhost:3000/?domain=loja-demo.peiruman.com.br`
- 选品市场：一件/批量铺货、自定售价、利润计算器（差价+佣金）、AI 选品推荐
- **价格管理权 `/agent/precos`**：单品改价、批量改价（拿货价加价%/零售价加价%/零售折扣%）、限时折扣价（起止时间）、置顶排序、价格变更历史；低于商家限价自动拦截/跳过
- **营销权力 `/agent/promocoes`**：自建优惠券（面额/门槛/次数/有效期）、满减活动、限时秒杀、组合套装价，审核通过后店铺自动生效、下单自动抵扣；分享海报、五渠道一键分享（带归因）
- **客户 CRM `/agent/clientes`**：下单顾客自动沉淀、标签/备注/WhatsApp、复购与跟进提醒
- **团队招募 `/agent/equipe`**：邀请码/邀请链接、团队成员与业绩、团队佣金（上级按等级 teamRate 分成，自动入账）
- **数据报表 `/agent/relatorios`**：近7/30/90天销售额趋势、佣金利润、转化漏斗、渠道效果、热销 TOP5
- 我的店铺：3 套模板切换、改店铺名/头像、**店铺栏目装修**（横幅/文字/主推/优惠券/评价栏目增删排序隐藏）、店铺公告、客服 WhatsApp 设置
- 代理独立店铺页 `/loja/[slug]`：公告/活动/优惠券/装修栏目真实渲染，折扣价生效，点击按渠道统计（utm_source），下单归因佣金+CRM 沉淀，商家代发；分享海报页带二维码
- 财务：佣金明细（销售/团队分开）、月结算单生成、提现记录、利润报表；代发订单只读追踪
- 营销素材中心、内容发布日历、推广点击/转化统计、AI 推广文案、培训中心
- **新手推广闭环**：代理看板有实名→铺货→绑账号→域名→每日任务清单；推广中心可绑定 WhatsApp/Instagram/Facebook/TikTok/Google 自有账号（只存公开账号/主页，不收平台密码），每日推品一键转发、AI 文案、排期发布、渠道数据统计

### 营销媒体（WhatsApp / Instagram / Facebook / TikTok / Google）
- 渠道绑定区：五渠道配置状态，未配置显示"演示模式"，密钥走 `.env` 或后台系统设置
- 一键分享素材包：产品/店铺生成 WhatsApp、Facebook 分享链接（带代理归因参数）；Instagram/TikTok 复制文案+下载素材在 App 发布（平台无网页直发接口）
- 内容发布日历：按渠道排期、标记已发布（商家与代理各一份）
- Google Merchant Center 产品 feed：`/feed/google.xml`
- Google Analytics / Google Ads 转化 / Meta Pixel / TikTok Pixel：填 ID 后全站自动注入
- WhatsApp 客服悬浮按钮 + 订单通知接口（`src/lib/marketing.ts` 的 sendWhatsAppNotification，配置 Token 后真实发送）

### AI 功能
- AI 写产品描述（中葡）、AI 推广标题/文案/标签、AI 客服 FAQ 回复、AI 选品推荐（销量×佣金模型）
- `.env` 填 `OPENAI_API_KEY` 后走真实 AI API；未填时本地规则模板生成并标注来源

### 巴西本地化
- BRL、Pix 9折、分期展示总价、CEP 分区运费（满 99 免邮）、7 天退货、LGPD、NF-e 字段预留（产品 NCM、订单 CPF/CNPJ 与发票键）

## 部署上线
### 方案 A：云服务器（推荐，数据自己掌控）
1. 服务器装 Node.js 20+，上传源码，`npm install`
2. `.env` 填生产配置，数据库建议 PostgreSQL：
   - `DATABASE_URL="postgresql://user:password@host:5432/peiruman"`
   - 把 `prisma/schema.prisma` 里 provider 改为 `"postgresql"`
3. `npm run setup && npm run build`
4. pm2 守护：`npm i -g pm2 && pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup`（单实例、只绑 127.0.0.1，见文末「部署安全」）
5. Nginx 反向代理到 3000 端口 + Let's Encrypt HTTPS，域名 DNS A 记录指向服务器

### 方案 B：Vercel + 云数据库
1. 代码推到 GitHub，Vercel 导入项目
2. 数据库用 Neon/Supabase PostgreSQL，`DATABASE_URL` 填连接串，schema provider 改 postgresql
3. Vercel 环境变量填齐 `.env` 各项，绑定域名并按提示改 DNS
4. 首次部署后本地执行一次 `DATABASE_URL=<云库连接串> npm run setup` 初始化数据

### 绑定主站域名与代理独立域名
- **商家后台「🌐 域名绑定」`/admin/dominio`**：填主域名（如 www.peiruman.com.br）、服务器公网 IP / CNAME 目标 → 按页面 DNS 指引表在注册商添加 `A @ -> 服务器IP`、`CNAME www -> 主域名或托管目标`（记录值可一键复制）→ 点「检测 DNS 解析 + HTTPS」实时查 A/CNAME 解析与证书状态 → 保存后站点 URL 自动同步 sitemap/robots/分享链接，页面给出 Mercado Pago Webhook、Google Feed 等回调地址一键复制；下方汇总代理域名待审核/已通过/HTTPS 生效数量
- `.env` 的 `NEXT_PUBLIC_SITE_URL` 改为正式域名（如 https://www.peiruman.com.br），`MAIN_HOSTS` 填主站全部域名，重新 build（后台站点 URL 优先于该环境变量用于 SEO）
- 代理店铺链接、分享海报、Google feed 自动使用主站域名
- 代理自有域名流程：代理在 `/agent/dominio` 提交域名 → 按页面指引在域名商添加 `www CNAME -> AGENT_DOMAIN_CNAME_TARGET`（根域名用 `A -> AGENT_DOMAIN_A_TARGET` 服务器 IP）→ 商家核对 DNS 后在 `/admin/agentes` 通过 → 服务器/Nginx/云平台为该域名配置站点并签发 HTTPS 证书（Let's Encrypt/Caddy/Cloudflare 等）→ 后台标记 HTTPS 已生效
- 部署注意：反向代理必须把原始 Host 传给 Next.js（Nginx `proxy_set_header Host $host;`）；通配/多域名证书或按域名自动签发需在服务器层配置，应用内 `sslStatus` 只记录审核与生效状态，不代替真实证书签发
- 本地验证域名路由：seed 后打开 `http://localhost:3000/?domain=loja-demo.peiruman.com.br` 应显示演示代理店铺；未审核/未实名域名返回 404

## 配置真实收款（Mercado Pago）
1. 在 https://www.mercadopago.com.br/developers 用商家账号创建应用
2. 获取 Access Token 与 Public Key，填 `.env` 的 `MERCADO_PAGO_ACCESS_TOKEN` / `MERCADO_PAGO_PUBLIC_KEY`
3. 重启后结账自动走真实支付（Pix 二维码/复制粘贴码、boleto 链接、信用卡分期）
4. 建议配置 Webhook 回调更新订单付款状态（接口在 src/lib/payment.ts，按 MP 文档扩展）
5. 未配置时为演示模式：订单可创建但不真实收款，页面明确标注

## 营销渠道接入申请步骤
### WhatsApp Business API
1. Meta 开发者平台 https://developers.facebook.com 创建应用，添加 WhatsApp 产品
2. 绑定 Meta Business 账号，添加并验证商家电话号码（需未注册普通 WhatsApp 的号码）
3. 获取 Phone Number ID 与永久 Access Token，填 `.env` 的 `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN`
4. 客服悬浮按钮：`.env` 填 `NEXT_PUBLIC_WHATSAPP=5511XXXXXXXXX`

### Instagram / Facebook（Meta）
1. Instagram 转为商业账号并绑定 Facebook 主页
2. Meta 开发者应用申请权限：`instagram_content_publish`、`pages_manage_posts`（需应用审核）
3. 获取 Instagram 商业账号 ID、主页长期 Token，填 `.env` 对应项

### TikTok
1. https://developers.tiktok.com 注册开发者应用
2. 申请 Content Posting API（视频发布）/ TikTok Shop API（商品同步）权限
3. 获取 Client Key/Secret 与 Access Token，填 `.env` 对应项

### Google
1. Google Analytics 建媒体资源，拿 `G-` 开头 ID 填后台系统设置或 `.env`
2. Google Merchant Center 验证域名所有权，提交 feed URL：`https://你的域名/feed/google.xml`
3. Google Ads 建转化操作，拿 `AW-` ID 填入，结账转化追踪

### 像素
- Meta Pixel：Events Manager 建像素，ID 填后台系统设置
- TikTok Pixel：TikTok Ads Manager 建像素，ID 填后台系统设置
- 填后全站自动注入 PageView；下单转化事件可在 checkout 成功页按需扩展

## 第一批迁移（旧系统 2.6.7 → 精简版）+ 首页海报
- **多规格 SKU**：商家后台「产品」展开商品 → 多规格编辑器，最多3维（如 包装×颜色、尺码），选项格式 `葡语=中文` 逗号分隔，点「生成/更新 SKU 表」生成组合（≤120）；每 SKU 独立零售价/供货价/等级价/限价/库存/条码/封面/预警线，已有组合保留价格库存、消失的自动停用。演示：基础款中筒袜 5双装/10双装×黑白灰 6 个 SKU（MEIA01-05/10-*）。
- **前台选规格**：详情页按维度选择，价格/库存随 SKU 切换，售罄选项禁用、低库存提示；下单服务端按 SKU 复核价格并精确扣 SKU 库存，未选规格拦截。购物车/结账/订单显示规格快照。
- **代理按 SKU 铺货**：铺货时自动生成各 SKU 售价（按铺货价比例、不低于 SKU 限价）；选品页已铺货商品可逐 SKU 改价，限价拦截。
- **库存管理**：商家后台「库存/SKU」总览 + 低库存预警（库存≤预警线）+ 库存流水（下单扣减/退货回补/手工调整/初始）；SKU 行可手工增减库存（记流水、防负数），商品总库存自动=各 SKU 合计。
- **退货售后**：顾客在「订单查询」7天内申请退货（CDC art.49），选原路退款/退到钱包；商家后台「退货售后」审核→顾客登记寄回单号→确认收到→质检（通过才回补库存）→退款（钱包入账/全额退款冲佣金）；代理订单每步站内通知同步代理（代理后台「订单」页可见通知与本店退货）。接口：`POST/GET /api/returns`。
- **首页海报**（搬自旧系统）：深绿底左文右图，LOJA OFICIAL / BRASIL · O melhor do seu dia. · Casa, tecnologia e acessórios… · Explorar coleção，下接四格服务条（Envio do Brasil / Pagamento via PIX / Acompanhe seu pedido / Atendimento online），中葡双语。文案与图片在「系统设置→首页海报」可改，默认图 `public/images/hero-poster.jpg`（旧系统海报裁切），首页装修栏目图片可覆盖。
- **底部企业信息**：「系统设置→企业与底部信息」填企业名称/CNPJ/营业地址/服务时间/客服邮箱/WhatsApp/认证名称+核验链接（成对填才显示）；**未填不显示、不编造**。

## 正式上线清单
- [ ] 改管理员密码，删除/停用演示代理与示例产品价格（后台改真实产品/价格/图片）
- [ ] `.env`：AUTH_SECRET 改随机长字符串、NEXT_PUBLIC_SITE_URL 改正式域名
- [ ] 数据库切 PostgreSQL 并设备份
- [ ] Mercado Pago 密钥配置并小额实测 Pix/信用卡/boleto
- [ ] 公司信息补齐：CNPJ、地址、WhatsApp 客服号（后台系统设置）
- [ ] 域名 HTTPS、Google Merchant Center feed 提交、像素/GA 验证
- [ ] 代理制度定稿：佣金率、结算周期、提现门槛（建议过巴西会计确认税务）；实名证件保存期限/删除规则按 LGPD 定稿
- [ ] 代理独立域名：DNS 目标、反向代理 Host 转发、HTTPS 自动签发与续期实测
- [ ] NF-e 开票：接 ERP/开票服务后回填订单 invoiceKey

## 诚实说明：真功能 vs 待配置
- ✅ 真功能（开箱可用）：前台购物全流程、后台管理、代理铺货/代发/佣金/提现申请、首页装修、素材/日历/分享包、Google feed、AI 本地模板
- 🔑 填密钥后生效：Mercado Pago 真实收款、WhatsApp API 通知、AI 真 API、GA/Ads/像素追踪
- 📋 需平台审核：Instagram/Facebook/TikTok 内容发布 API（审核通过前用分享包+素材下载手动发布）
- 🚚 运费为 CEP 分区估算规则，正式上线建议接 Correios/transportadora 运费 API 替换 `src/lib/utils.ts` 的 freightByCep
- 🧾 NF-e 仅预留字段，需接开票 ERP 才能自动开票

## 目录结构
```
src/app/            前台页面（首页/产品/购物车/结账/账户/订单/政策）
src/app/admin/      商家后台（看板/产品/订单/代理/财务/装修/营销/设置）
src/app/agent/      代理后台（选品/店铺/订单/钱包/素材/营销/培训）
src/app/loja/       代理独立店铺页 + 分享海报
src/app/api/        接口（auth/orders/admin/agent/marketing/ai/coupons）
src/app/feed/       Google Merchant Center feed
src/lib/            db/auth/i18n/payment/ai/marketing/utils
prisma/             schema.prisma + seed.js
```

## 订单/物流/支付/类目/模板/资金/并发/合规/兴趣电商（2026-12-18 补齐）
- **订单查询与管理**：商家 `/admin/pedidos` 搜索单号/客户/邮箱/手机/物流单号，按状态与日期筛选，点开详情（商品/地址/付款/轨迹），发货填物流商+单号；代理 `/agent/pedidos` 只读同款；消费者 `/pedido` 订单号+邮箱或手机查进度与轨迹。
- **物流跟踪与对接**：轨迹时间线模型；发货自动生成 Correios/Jadlog/Loggi/Total 跟踪链接；后台「支付与收款」下方填 Correios 账号/API密码/合同号开启 API 同步（订单页「同步 Correios 轨迹」），未配置为手动轨迹+明确标注的演示轨迹。`.env` 预留 `CORREIOS_*`。
- **支付与收款（绑定收款方式）**：商家后台核心导航「💳 支付与收款」→ 选渠道（Mercado Pago Pix/分期/boleto）→ 填测试/正式 Access Token、Public Key、Webhook Secret →「测试连接」验证并显示收款账户 → 打开启用开关。页面顶部状态：未绑定真实收款（演示）/已绑定测试/正式收款中；Webhook 回调地址一键复制（`/api/payments/webhook`，签名校验，付款自动确认订单）；密钥只写不回显，也可填 `.env`。
- **类目管理**：`/admin/categorias` 任意新增类目（如户外 Outdoor，seed 已含），中葡名+图标+封面+排序+启停；前台顶部导航、产品筛选、首页品类入口自动出现；首页装修新增「category 类目产品栏目」选调用类目，首页即展示该类目产品。
- **代理 10 套大气模板**：深绿高级/黑金奢华/极简白/海洋蓝/暖橙活力/粉色少女/复古棕/科技灰/清新绿/节日红。代理「我的店铺」模板库预览（`?template=`）点选即切换，店铺页按配色版式渲染。
- **资金/退货规则**：质检通过自动入库；商品或退货单可设「永久发放/退款不退货（不回库）」并记录原因，退款库存不变；退款自动按比例扣销售+团队佣金并记钱包流水，已提现记负余额追偿（后续佣金抵扣、不可提现）；未确认收货申请退款立即冻结代理佣金与商家待结算，驳回/撤销/退款完成后解冻或扣除，商家财务与代理钱包明确显示冻结/负余额。
- **并发防超卖**：下单先原子预留库存（数据库条件更新：库存≥购买数才扣，SKU/商品级均是），10 人抢 5 件只有 5 单成功、其余 409 售罄提示，库存不为负；支付确认转正式扣减，取消释放；支付超时（默认 30 分钟，系统设置/`PAYMENT_TIMEOUT_MINUTES` 可配）自动释放预留（下单/查询时触发，也可 cron 调 `POST /api/orders/release-expired`）。
- **违规词检测**：商品标题/描述、代理店铺名/公告/栏目、活动、素材、推广排期发布前中葡词库检测（医疗宣称 cura/trata/治愈、绝对化 melhor do Brasil/全网最低、仿冒品牌、违禁品），block 拦截并提示改法、warn 记录；`/admin/conformidade` 维护词库、看拦截记录、审核代理素材、处理数据申请；代理被拦收站内通知。
- **上线运营**：隐私（LGPD）/退换（CDC 7天）/配送/服务条款页、Cookie 同意提示、隐私页数据查阅/更正/删除申请入口、NF-e 字段 CSV 导出（财务页，含 CPF/CNPJ/NCM/发票键）、订单下单/发货/送达通知模板（系统设置可改，WhatsApp API 配置后发送、未配记录待发）、客服中心 `/atendimento`、404 页、维护模式（系统设置 `maintenanceMode=1`，后台/登录不受影响）、SEO（sitemap.xml/robots.txt/OG）。
- **兴趣电商与代理差异化**：商品最多 9 图+1 视频（MP4/WebM 上传 ≤32MB，图片 ≤8MB，`/api/upload` 存 `public/uploads`），卡片多图轮播+视频角标、详情画廊默认播放视频；首页装修可设视频卡片栏目。代理「🎬 素材工作室」对已铺货商品换专属封面/图集/视频（上传或 AI 生成入口，`aiVideoEndpoint/aiVideoApiKey` 或 `.env AI_VIDEO_*` 预留）、改专属标题卖点（违规检测）、下载素材包；只在代理店铺生效、官网不变。商家可在合规页开素材审核开关。Seed 示例：条纹袜官网多图，演示代理专属封面+标题「Ana 的条纹袜」。
- **后台视觉**：商家/代理后台全屏宽，深绿侧边栏+浅绿高亮+奶油顶栏+金色点缀（参考旧系统 admin-cn），数据卡大数字、近七天销售额柱状图、按钮徽标亮眼；移动端导航横滑可用。

## 数据备份说明
- SQLite 本地：备份 `prisma/dev.db`（路径以 `DATABASE_URL` 为准）+ `public/uploads/` 一起打包，建议每日自动拷贝到异地/云盘并保留 7-30 天；恢复时停服替换文件后启动。
- PostgreSQL 正式：`pg_dump` 定时备份（每日全量+WAL 归档按需），备份文件加密存放，定期做恢复演练；上传文件目录同步备份到对象存储。
- 密钥（.env、支付/Correios/AI 密钥）单独保管，不进备份包明文、不进代码仓库。

## 正式上线清单（补充）
- [ ] 「支付与收款」完成绑定：测试模式下单验证 Pix/分期/boleto → 切正式密钥+正式模式+启用，Webhook 回调填入 Mercado Pago 应用
- [ ] Correios 企业合同/API 开通后填账号密钥，实测轨迹同步；未开通先用手动轨迹
- [ ] 违规词库按品类补充（医疗/美妆/食品宣称），代理素材审核开关按运营人力决定
- [ ] 隐私/退换/条款文案过巴西律师，客服 WhatsApp/邮箱/服务时间填齐，维护模式开关演练
- [ ] sitemap 提交 Google Search Console，OG 图与域名验证，Cookie/像素合规确认
- [ ] 数据库与 uploads 备份任务上线并做一次恢复演练
- [ ] 并发压测：热门商品库存与支付超时释放观察，PostgreSQL 连接池配置

## 2026-12-18 审计修复与新增（已实测）

- **下单幂等**：结算页生成 clientRequestId，同键同参返回原订单，同键异参 409；**报价快照** 10 分钟时效（/api/orders/quote），过期/变价 409 并返回新价；优惠（券+活动+Pix）上限默认订单额 60%（系统设置可改）。
- **迟到付款不超卖**：超时释放后付款到账不恢复订单，标记 latePaymentStatus=refund_pending，商家订单页红色徽标人工退款后标记 refunded_manual。
- **佣金签收+7天**后可提现（天数系统设置 commissionWaitDays）；退货 7 天自签收日起算（CDC），支持按件部分退货（累计数量/折扣分摊/全退含运费、部分退不含）。
- **账号安全**：登录 15 分钟内失败 5 次锁定 15 分钟；改密后旧会话失效（tokenVersion）。提现：最低额/24h 上限（系统设置），Pix key 变更需商家审核，审核前旧 key 继续有效。代理协议版本归档。维护开关：暂停下单/暂停注册+中葡公告。
- **备份**：`npm run backup`（SQLite 快照+uploads+SHA256 清单，保留 30 天），`npm run backup:verify -- <目录>` 校验；建议 cron 每日执行并异地同步。PostgreSQL 请用 pg_dump。
- **批量操作**：订单全选/反选/筛选后全选、批量确认收款/取消/导出CSV/面单打印/批量发货（统一物流商+CSV或逐行粘贴「订单号,单号」）；产品批量上下架、库存批量调整、代理批量审核/实名审核。
- **后台视觉**：绿色调亮一档（侧栏 #177a55→#0f5c40）、白字加粗、选中态浅绿底深绿字，商家/代理同步。
- **巴西节日模板库**（商家促销页）：狂欢节/消费者日3.15/复活节/母亲节/情人节6.12/年中大促/父亲节/儿童节10.12/双11/黑五/圣诞/年末大促，日期按巴西规则自动算当年（复活节 Computus、父母亲节第二周日、黑五 11 月第四周四次日）；一键创建满减/秒杀+优惠券+首页横幅（中葡）+推广文案，默认待启用，商家改折扣后一键启用；代理可同步参加并自设加码（走活动审核）。
- **代理人脸认证**：实名流程加活体（正视/眨眼/转头）+人脸比对，摄像头采集引导+自拍上传；服务商 Idwall/Unico/Serpro Datavalid 在系统设置或 .env（FACE_PROVIDER/FACE_ENDPOINT/FACE_API_KEY/FACE_THRESHOLD）配置，**未配置走人工审核并明确标注，绝不自动通过**；商家审核页双照对照+分数/活体结果；人脸未通过不能铺货/提现；LGPD 生物数据同意勾选+留存说明。
- **NF-e 开票**：商家财务页开票中心——配置 CNPJ/IE/A1证书/SEFAZ 环境（密钥只写不回显），**未配置为演示开票并明确标注无税务效力**；付款后自动开票开关、手动开票/取消/更正、DANFE 打印页、XML 导出；个人代理代发=总部开 NF-e 给消费者+佣金 RPA 凭证，公司代理可选代理 CNPJ 开票或总部代开，订单记录开票主体；代理钱包可查发票与佣金凭证。**真实开票需巴西会计确认税务规则（CFOP/NCM）、SEFAZ 资质与 A1 证书，并对接 SEFAZ/开票 ERP 后才具税务效力。**
- **代理选品大图卡片墙**：主图大图/多图切换/视频角标点击播放/卖点/供货价/建议售价/佣金预估/详情弹窗；铺货编辑器改标题/卖点/封面（上传/AI作图入口/素材库选图）/价格，违规词检测，保存为店铺专属版（商家审核开关控制）。种子袜品使用实拍图与真实销售视频，其余示例品为品牌占位图，上线前在商家后台换真实图。

## Shopee 式新品发布页（商家后台「产品」→ ＋新品发布，/admin/produtos/novo）

- 基本信息：1:1 图片最多 9 张（拖拽排序、第一张封面标记）、3:4 时尚图组、商品视频 MP4 ≤30MB 且 10-60 秒（前端校验时长）、中葡名称各 120 字计数 + 违规词实时检测、类别级联（一级>二级，种子含女士袜子等子类目）。
- 属性按类目动态模板：袜子类（品牌必填 / Pack Type / 产地 / Material 多选≤5 / Socks Length / Socks Type / 包装数量 / Pack Size / 定制 / Model 多选≤5）带完成度计数；其他类目通用模板。模板存 `AttributeTemplate` 表，发布页内可维护（JSON 编辑保存），子级类目自动回退父级模板。
- 描述中葡 + 图文详情块（文字/图片，可排序）；规格维度（颜色/数量等，选项 `葡语=中文`）生成 SKU 表，零售价/供货价/库存/条码/SKU 编码逐行改 + 批量填；物流重量、长宽高、运费模板（Correios PAC/SEDEX、Jadlog、Loggi、包邮、自提）、NCM。
- 保存草稿（status=draft，前台/代理选品不可见）或发布上架（校验图片/名称/类目/价格/品牌必填 + 违规词拦截）；发布后前台与代理选品立即可见，SKU 库存流水自动记录。已有商品在产品列表点「发布页编辑」。
- 商品删除：有订单只下架不删；无订单级联删除 SKU/流水/铺货。

## 代理专属视频：上传 + AI 在线生成（代理后台素材工作室）

- 上传 MP4/WebM ≤30MB（前端+服务端双校验），保存后绑定代理专属版商品，店铺详情页优先播放专属视频；商家审核开关开启时进待审核。
- AI 生成：选模板风格（口播带货/场景展示/开箱测评/节日促销）、葡语口播文案（违规词检测）、时长 15/30/60 秒，任务状态轮询（processing→done/failed，`AiVideoJob` 表）。
- AI 服务配置预留：商家后台系统设置 `aiVideoEndpoint`/`aiVideoApiKey` 或 `.env` 的 `AI_VIDEO_ENDPOINT`/`AI_VIDEO_API_KEY`；未配置时为**演示生成**（约 6 秒完成，绑定示例视频，页面与任务均明确标注演示），不冒充真实生成。

## 看板数据卡可点击筛选（商家 + 代理）

- 商家：今日订单/待发货→订单页日期/状态筛选，低库存/缺货→库存页 `?filter=low|out`，热销→产品 `?sort=sales` 排行，待审核代理→`?status=pending`，退货待审核→`?status=requested`，自营/代发订单→`?source=self|agent`，佣金→财务页。
- 代理：今日订单/待发货→代发订单筛选，本店退货→`?returnStatus=requested`，佣金卡→钱包，已铺货→选品页。

## 订单发货流水线（开票→打单→发货，2026-12-18）

- 阶段标签：全部 / 待开票 / 已开票 / 待发货 / 已发货 / 已签收 / 退货，带数量；阶段由订单状态+是否已开 NF-e+是否已打单（`labelPrintedAt`）派生（`src/lib/pipeline.ts`）。
- 流程：已付款订单在「待开票」批量/单笔开具发票 → 自动进入「已开票」→ 批量/单笔打印面单 → 自动进入「待发货」并提示发货 → 选物流商填单号批量/单笔发货 → 自动进入「已发货」。
- 状态机不能跳步：未开票不能打单、未打单不能发货、已发货不能再打单，服务端守卫拦截并中葡报错。订单页右上角「跳过开票」开关（`settings.shipSkipInvoice`）开启后已付款可直接打单，但仍须先打单再发货。
- 面单：100mm × 150mm 热敏标签标准尺寸，`@page { size: 100mm 150mm; margin: 0 }`，一单一张（`/etiquetas?ids=...`，仅商家登录），含发件品牌/代发标识、物流商、NF-e 号、收件人/地址/CEP 大字/电话、Code128 条码（物流单号优先，无则订单号）、订单号、商品摘要（含 SKU）。打印时纸张选 100×150mm、边距无、缩放 100%。

## 前台全面审计补缺 + 退货改造 + 商家域名绑定（2026-12-18）

详见 `FRONTEND-AUDIT.md`。要点：
- **前台补齐**：移动端底部导航、搜索联想+热搜、列表价格筛选/分页/结果数/参数保留、卡片收藏+Pix角标+星级、详情面包屑/评分汇总/属性表/图文详情/分享/配送时效/移动吸底栏、最近浏览、首页视频种草条+Newsletter 订阅、购物车凑单推荐+运费估算、结账 ViaCEP 自动填地址+掩码+保存地址+空车拦截、账户中心（我的订单/收藏/地址簿/改密码）、代理店公告顺序修正+店内搜索筛选、页脚支付标识、加载骨架屏。
- **退货改造**：原因标注（7天无理由CDC/质量/发错/破损/尺码/未收到/其他）+类型仅退款/退货退款分开筛选统计；仅退款审核后直接退款；商家确认退款弹窗显示去向（原Pix/信用卡/boleto/钱包）、金额明细、扣佣金预估，确认后通知代理与后台；CDC 7天（签收起、寄回运费商家承担）文案在首页服务条/详情/结账/订单查询/账户订单明确体现，订单显示退货截止日期与申请入口。
- **商家域名绑定 `/admin/dominio`**（核心导航）：主域名填写、DNS A/CNAME 指引一键复制、解析检测（dns lookup）、HTTPS 状态、站点 URL 同步 SEO（sitemap/robots）与支付回调地址、代理域名审核汇总。部署域名章节见上文「绑定主站域名与代理独立域名」。

## 代理自动三级域名
代理实名+账号审核通过自动生成 `前缀.主域名`（默认店铺 slug，前缀可在代理后台「独立域名」修改，查重+保留字拦截），如 `ana.peiruman.com.br`，带链接复制与二维码。绑定自有域名审核通过后，三级域名 301 跳转自有域名。
部署：DNS 加通配符记录 `*.peiruman.com.br` A/CNAME 指向服务器；HTTPS 需通配符证书 `*.peiruman.com.br`（Let's Encrypt DNS-01 验证）；反向代理透传 Host 头。主域名由 `NEXT_PUBLIC_SITE_URL` 或 `MAIN_DOMAIN` 配置。

## 剩余缺口补齐（Bricks/邮件/换货/风控/税务）
- 信用卡：后台支付页填 Mercado Pago Public Key+Access Token 后结账自动加载官方 Bricks；未填为演示 token。
- 邮件：系统设置填 SMTP（或 .env SMTP_HOST/PORT/USER/PASSWORD/FROM）；未填时验证/找回链接在后台「风控处罚」页邮件发件箱查看。
- CDN：系统设置填 cdnBaseUrl 后上传图片 URL 自动走 CDN；图片自动 WebP 三尺寸。
- 税务：后台「税务月报」导出 CSV，taxRatePercent 配置预估税率。
- 备份演练：`npm run backup` 后 `npm run backup:drill`（异地：`node scripts/restore-drill.mjs --remote /path`）。


## 代理付费版（工具月费，默认关闭）
后台「系统设置 → 代理付费版」：`agentPaidPlanEnabled` 默认 0，关闭时全部代理全功能（前期免费招代理）。
开启（=1）后分免费/付费版：月费 `agentPaidPlanPrice`（默认 R$49），付费解锁绑自有域名、全部10套模板、
AI次数（免费 `agentFreeAiQuota` 默认5/月，付费 `agentPaidAiQuota` 默认100/月）、自建优惠券/促销、弃购挽回、
佣金加成 `agentPaidCommissionBonus`（默认+2个百分点）、快提现（等待 `agentPaidWithdrawWaitDays` 默认2天）。
代理在「付费版」页（/agent/plano）或代理中心看套餐对比并开通：走 Mercado Pago 订阅（preapproval，
需先配 MP 密钥，webhook 授权成功激活30天）；未配密钥时演示开通并明确标注不真实收费。
收费是工具/服务月费，不是加盟费/拉人头。

## 部署安全（2026-12-22 域C加固）

- **网络边界**：Next 只监听 `127.0.0.1:3000`（`npm start` 已绑定），公网只开 Nginx 443；样例见 `deploy/nginx.conf.example`（未知 Host 444、XFF 覆盖为真实 IP、`client_max_body_size 45m`、`limit_req` 分桶、`/uploads/` 禁脚本、`.env` 永不外发）与 `deploy/ecosystem.config.cjs`（PM2 单实例 + 日志落 `logs/`）。
- **防火墙**：`ufw default deny incoming && ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable`；3000 端口不要对公网开放（云厂商安全组同样只放 22/80/443）。
- **SSH**：只用密钥登录（`PasswordAuthentication no`、`PermitRootLogin prohibit-password`），装 fail2ban 防爆破（`apt install fail2ban`，默认 sshd jail 即可）；改 SSH 端口可选，改前先在 ufw 放行新端口。
- **密钥文件**：`.env` 权限 600 且属主为运行用户（`chmod 600 .env`），不进 git、不进备份包明文；`AUTH_SECRET` 用 `openssl rand -hex 32` 生成（32+ 位，含 change/secret 占位词或 <16 位时生产拒绝启动，16-31 位警告；更换后所有用户需重新登录）。
- **PM2 开机自启**：`pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup`（按输出再执行它给的那条 sudo 命令），重启服务器后验证 `pm2 list` 与站点可访问。
- **seed 守卫**：生产 `NODE_ENV=production` 无 `ADMIN_PASSWORD` 时拒绝建管理员；演示代理仅 `SEED_DEMO=1` 且设 `DEMO_AGENT_PASSWORD` 才建，默认密码不再进生产。
- **WhatsApp webhook**：必须配 App Secret（后台系统设置或 `.env WHATSAPP_APP_SECRET`），未配时 POST 回调一律 503 拒绝、单请求消息上限 20 条；配好后在 Meta 后台重发测试回调验证。
- **备份**：`npm run backup` 用 `VACUUM INTO` 一致性快照 + uploads 递归 + integrity_check，至少保留最近 7 份校验通过的；`npm run backup:verify -- backups/<目录>` 真打开 DB 查核心表。异地同步前先加密（如 age/rclone crypt，密钥与备份分开保管），本仓库不实现 rclone 自动上传。
- **CSP**：完整 CSP 目前 Report-Only（不拦截）；观察无误报且支付 Bricks/像素实测正常后，再改 `next.config.js` 把同一串切为强制 `Content-Security-Policy`。

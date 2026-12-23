# 个人中心移动端重构 2026-12-22

## 结构
- 手机端 /conta*（个人中心/订单列表/订单详情/账户设置）隐藏商城完整头部：公告条、搜索框、分类导航、代理横幅均不显示（Header 按 pathname 隐藏，分类抽屉保留，底栏「分类」仍可打开）；页脚与 WhatsApp 悬浮手机端隐藏。桌面端保持原头部+侧栏。
- 独立简洁顶栏 AccountTopBar：返回 / 标题 / 通知（未读角标）/ 设置，sticky + iOS 安全区；保留底部五栏导航。
- 用户信息小高度白卡：头像、昵称、会员身份（PEIRUMAN 会员/认证代理/代理审核中/商家）、邮箱；用户名 flex-1 min-w-0 truncate 不被挤压；退出登录移至账户设置底部。

## 代理身份
- 普通消费者：黑底+低饱和香槟金（#c9a86a）代理推广卡「你来销售，我们发货 / 巴西本地仓库 · 无需囤货 · 一件代发」，了解合作→/parceiros，立即加入→现有升级代理表单。
- 代理审核中：认证引导卡→/agent/identidade。
- 已开通代理：代理中心卡，真实累计收益/可提现/代理订单数（summary 接口按 Commission 聚合，冲回不计，不虚构），入口：代理订单/推广链接（/agent/loja）/商品素材/收益结算，均已实现页面。
- 底栏动态：/api/auth/me 判断 role=agent 且 status=approved →「代理中心」→/agent，否则「成为代理」→/parceiros（sessionStorage 缓存防闪烁）。

## 订单
- 五线性图标入口：待付款/待发货/待收货/待评价/退款售后（真实计数角标）+ 全部订单 + 最近一笔订单；完整列表在「我的订单」页签（筛选：全部/待付款/待发货/待收货/已签收）。
- 订单卡金额明细：商品金额/运费（免邮标注）/优惠（折扣+钱包+礼品卡）/实付/实际退款（refundAmount 或退货退款完成金额）。
- 状态动态操作（均 min-h 44px，底栏不遮挡）：继续付款、物流查询（trackingUrl 外链或详情）、取消订单（走原接口，已付款走退款审核）、去评价、申请退货、退款详情、再次购买（原商品/规格加购）、订单详情、删除记录。
- 删除仅隐藏用户端（customerHiddenAt），仅已取消/已退款，后台交易与财务记录保留（原逻辑未改）。

## 常用服务（只放已实现）
我的优惠券、我的收藏、浏览记录（pm_recent 本地记录）、收货地址、WhatsApp 客服（→/atendimento 客服中心）、电子发票 NF-e（本人订单已开具发票列表，含号码/金额/44位密钥复制，演示发票标注）、消息通知、账户与安全（资料/改密/语言/数据导出/注销/退出登录）、语言设置（中葡切换）。
未实现功能未放置无效按钮。

## 视觉/双语/适配
- 线性 SVG 图标（AccountUI Icon），个人中心去除 Emoji 图标；黑白品牌风，代理区香槟金点缀；卡片统一 rounded-2xl、边距 px-4、按钮 min-h-44px，减少大面积黑底与胶囊按钮。
- 全部新增文案中葡双语；320/375/390/430 宽度算术审计：五图标每格约 54–78px，葡语长标签（Reembolsos/A receber）break-words 换行不溢出；订单号 break-all；金额 whitespace-nowrap；顶栏安全区 padding；body 底部留白防底栏遮挡操作按钮。
- 未破坏登录/订单/Pix/退款/代理绑定/后台：仅新增接口字段（orders 金额/退款/发票/再次购买 ID，summary 代理收益/发票），原逻辑不变。

## 测试（本地临时库 + 生产构建）
- tsc 通过；build 通过（本地需 AUTH_SECRET 覆盖占位值，线上已有真实密钥）。
- 临时库造普通消费者 + 已认证代理 + 6 种订单状态（created/paid/shipped/delivered/cancelled/refunded）实测：
  - 登录两者成功；summary 计数 pendingPay/toShip/shipping/delivered/total=1/1/1/1/6，toReview=1，普通用户 agent=null；
  - 代理真实收益 totalEarnings=15.5（10.5 available + 5 pending，99 reversed 不计）、available=10.5、orders=1；
  - NF-e 列表返回已开具发票（号码/密钥/金额）；
  - orders 接口每单 subtotal/freight/discount/total/refundAmount/invoice/trackingUrl/productId 正确，created canPay=true；
  - 删除已退款单成功仅隐藏（DB customerHiddenAt 置位、订单行保留），删除已付款单被拒；
  - 冒烟 /、/conta、/conta?tab=pedidos、/conta?tab=config、/conta/pedido/PMTEST1、/parceiros、/produtos 均 200。
- 未测真机手感与真实 Pix 付款（逻辑未改）。

## 部署
解压覆盖后（幂等加列，不要 db push）：
`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`

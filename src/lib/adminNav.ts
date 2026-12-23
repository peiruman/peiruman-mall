// B1 商家后台十大中心导航定义（唯一数据源：侧栏/抽屉/底栏/面包屑/功能搜索共用）。
// 红线：全部沿用旧路由 URL，不新增/不删除入口；权限过滤在 admin/layout.tsx 按原 PERM_OF 等价执行，
// 本文件只描述结构与中葡文案/搜索关键词，不做权限判断。
export type AdminNavItem = { href: string; zh: string; pt: string; kw: string; gold?: boolean };
export type AdminCenter = { id: string; zh: string; pt: string; icon: string; items: AdminNavItem[] };

export const ADMIN_CENTERS: AdminCenter[] = [
  { id: "workbench", zh: "经营工作台", pt: "Gestão", icon: "grid", items: [
    { href: "/admin", zh: "工作台", pt: "Painel", kw: "看板 数据 销售额 今日 本月 painel dados vendas hoje" },
    { href: "/admin/relatorios", zh: "经营报表与对账", pt: "Relatórios e conciliação", kw: "渠道 对账 利润 报表 canais conciliação lucro relatório" },
  ]},
  { id: "storefront", zh: "商城装修", pt: "Vitrine da loja", icon: "store", items: [
    { href: "/admin/homepage", zh: "首页装修", pt: "Página inicial", kw: "海报 横幅 栏目 hero banner página inicial vitrine" },
    { href: "/admin/parceiros", zh: "代理招募页", pt: "Página de parceiros", kw: "招募 落地页 parceiros recrutamento" },
    { href: "/admin/real-life", zh: "真人实拍墙", pt: "Fotos reais", kw: "实拍 审核 fotos reais clientes" },
    { href: "/admin/materiais", zh: "素材库", pt: "Materiais", kw: "图片 视频 素材 mídia materiais vídeo foto" },
  ]},
  { id: "products", zh: "商品中心", pt: "Produtos", icon: "box", items: [
    { href: "/admin/produtos", zh: "产品/SKU", pt: "Produtos/SKU", kw: "商品 上架 下架 发布 produto sku publicar" },
    { href: "/admin/precos", zh: "价格体系", pt: "Preços", kw: "价格 供货价 成本价 佣金率 preço custo comissão" },
    { href: "/admin/categorias", zh: "类目管理", pt: "Categorias", kw: "分类 类目 categoria" },
  ]},
  { id: "trade", zh: "交易中心", pt: "Pedidos e entregas", icon: "receipt", items: [
    { href: "/admin/pedidos", zh: "订单/发货", pt: "Pedidos/envio", kw: "订单 发货 物流 面单 pedido envio etiqueta rastreio" },
    { href: "/admin/devolucoes", zh: "退货售后", pt: "Devoluções", kw: "退货 退款 售后 devolução reembolso troca" },
    { href: "/admin/frete", zh: "运费模板", pt: "Frete", kw: "运费 免邮 物流 frete entrega cep" },
  ]},
  { id: "agents", zh: "代理中心", pt: "Revendedores", icon: "users", items: [
    { href: "/admin/agentes", zh: "代理/实名/域名", pt: "Revendedores/identidade/domínio", kw: "代理 实名 审核 等级 域名 revendedor identidade domínio nível", gold: true },
    { href: "/agent", zh: "代理后台预览", pt: "Prévia do revendedor", kw: "预览 只读 prévia revendedor", gold: true },
  ]},
  { id: "finance", zh: "财务中心", pt: "Financeiro", icon: "wallet", items: [
    { href: "/admin/financeiro", zh: "佣金与提现", pt: "Comissões e saques", kw: "佣金 提现 钱包 comissão saque pix" },
    { href: "/admin/pagamentos", zh: "支付与收款", pt: "Pagamentos", kw: "支付 收款 mercado pago pix cartão boleto pagamento" },
    { href: "/admin/fiscal", zh: "税务/NF-e", pt: "Fiscal/NF-e", kw: "税务 发票 nf-e danfe imposto fiscal" },
  ]},
  { id: "warehouse", zh: "仓储中心", pt: "Estoque", icon: "warehouse", items: [
    { href: "/admin/estoque", zh: "仓库/库存", pt: "Estoque", kw: "库存 入库 出库 盘点 低库存 estoque inventário" },
  ]},
  { id: "marketing", zh: "营销中心", pt: "Marketing", icon: "megaphone", items: [
    { href: "/admin/cupons", zh: "优惠券", pt: "Cupons", kw: "优惠券 折扣码 cupom desconto" },
    { href: "/admin/promocoes", zh: "活动总控", pt: "Promoções", kw: "活动 促销 特惠 promoção oferta campanha" },
    { href: "/admin/marketing", zh: "推广链接", pt: "Links de divulgação", kw: "推广 渠道 像素 链接 divulgação pixel link" },
    { href: "/admin/crescimento", zh: "增长工具", pt: "Crescimento", kw: "增长 弃购 礼品卡 分群 crescimento carrinho abandonado" },
  ]},
  { id: "customers", zh: "客户中心", pt: "Clientes", icon: "user", items: [
    { href: "/admin/clientes", zh: "客户CRM/会员", pt: "Clientes/membros", kw: "客户 会员 crm cliente membro cpf" },
    { href: "/admin/avaliacoes", zh: "评价管理", pt: "Avaliações", kw: "评价 评分 评论 avaliação review" },
    { href: "/admin/notificacoes", zh: "通知中心", pt: "Notificações", kw: "通知 消息 notificação mensagem" },
  ]},
  { id: "system", zh: "系统中心", pt: "Sistema", icon: "gear", items: [
    { href: "/admin/alertas", zh: "异常预警", pt: "Alertas", kw: "预警 异常 alerta risco" },
    { href: "/admin/sistema", zh: "员工子账号", pt: "Equipe e permissões", kw: "员工 子账号 权限 角色 equipe permissão funcionário" },
    { href: "/admin/logs", zh: "操作日志", pt: "Registros", kw: "日志 记录 log registro auditoria" },
    { href: "/admin/risco", zh: "风控处罚", pt: "Risco e penalidades", kw: "风控 处罚 冻结 risco penalidade" },
    { href: "/admin/conformidade", zh: "合规/数据权利", pt: "Conformidade", kw: "合规 隐私 数据 lgpd conformidade privacidade" },
    { href: "/admin/dominio", zh: "域名绑定", pt: "Domínio", kw: "域名 https 证书 domínio certificado" },
    { href: "/admin/configuracoes", zh: "系统设置", pt: "Configurações", kw: "设置 配置 公告 店铺 configurações ajustes loja" },
    { href: "/admin/conta", zh: "账号安全", pt: "Segurança da conta", kw: "密码 安全 两步验证 senha segurança 2fa" },
    { href: "/admin/ajuda", zh: "帮助中心", pt: "Ajuda", kw: "帮助 教程 ajuda tutorial" },
  ]},
];

// 功能搜索的配置项直达（仍跳旧页面，不迁移配置；perm 与原 PERM_OF 同口径，layout 过滤后才下发）
export type AdminSearchExtra = AdminNavItem & { perm?: string; centerZh: string; centerPt: string };
export const ADMIN_SEARCH_EXTRAS: AdminSearchExtra[] = [
  { href: "/admin/configuracoes", zh: "Pix 折扣设置", pt: "Desconto no Pix", kw: "pix 折扣 优惠 desconto", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "免邮门槛设置", pt: "Frete grátis (valor mínimo)", kw: "免邮 门槛 frete grátis", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "维护模式/暂停下单", pt: "Manutenção/pausar pedidos", kw: "维护 暂停 manutenção pausar", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "公告条文案", pt: "Barra de aviso", kw: "公告 aviso barra", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "邮件 SMTP 设置", pt: "E-mail SMTP", kw: "邮件 smtp 邮箱 e-mail", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "NF-e 开票配置", pt: "Configuração NF-e", kw: "nf-e 发票 token nota fiscal", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/configuracoes", zh: "像素/GA/广告 ID", pt: "Pixel/GA/Ads", kw: "像素 pixel ga ads meta tiktok google", perm: "settings", centerZh: "系统中心", centerPt: "Sistema" },
  { href: "/admin/pagamentos", zh: "Mercado Pago 凭据", pt: "Credenciais Mercado Pago", kw: "mercado pago 密钥 token credencial", perm: "settings", centerZh: "财务中心", centerPt: "Financeiro" },
  { href: "/admin/financeiro", zh: "提现审核", pt: "Aprovar saques", kw: "提现 审核 saque aprovar", perm: "finance", centerZh: "财务中心", centerPt: "Financeiro" },
  { href: "/admin/produtos/novo", zh: "发布新产品", pt: "Publicar novo produto", kw: "发布 新品 publicar novo produto", perm: "products", centerZh: "商品中心", centerPt: "Produtos" },
];

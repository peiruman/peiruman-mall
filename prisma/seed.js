// PEIRUMAN 种子数据：品类、示例产品（价格为示例，上线前在后台改）、管理员、演示代理、优惠券、素材、首页栏目、培训
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");
const db = new PrismaClient();
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
}
// 生产守卫：NODE_ENV=production 时，无 ADMIN_PASSWORD 拒绝建管理员（防默认密码 admin123 上线）；
// 演示代理生产默认不建，仅 SEED_DEMO=1 且设了 DEMO_AGENT_PASSWORD 才建（防 agente123）。
// 非生产保持原行为（本地演示），SEED_DEMO=0 可显式关闭演示数据。
const IS_PROD = process.env.NODE_ENV === "production";
const DEMO_ENABLED = process.env.SEED_DEMO !== "0" &&
  (!IS_PROD || (process.env.SEED_DEMO === "1" && !!process.env.DEMO_AGENT_PASSWORD));
async function main() {
  // 一级大类（导航 mega 菜单，悬停展开二级子类目）；旧 slug 保留不破产品/栏目引用
  const cats = [
    ["tecnologia", "3C · Eletrônicos", "3C数码", 1], ["vestuario-calcados", "Vestuário e Calçados", "服饰鞋帽", 2],
    ["beleza", "Beleza e Cuidados", "美妆个护", 3], ["casa", "Casa e Vida", "家居生活", 4],
    ["outdoor", "Esporte e Outdoor", "运动户外", 5], ["mae-bebe", "Mãe e Bebê", "母婴用品", 6],
  ];
  const catIcons = { "vestuario-calcados": "👗", "calcados-meias": "🧦", lingerie: "🩲", beleza: "💄", casa: "🏠", tecnologia: "📱", acessorios: "👜", outdoor: "🏕️", "mae-bebe": "🍼" };
  const catMap = {};
  for (const [slug, namePt, nameZh, sort] of cats) {
    catMap[slug] = await db.category.upsert({ where: { slug },
      update: { namePt, nameZh, sort, parentId: null, icon: catIcons[slug] || "🛍️" },
      create: { slug, namePt, nameZh, sort, icon: catIcons[slug] || "🛍️" } });
  }
  // 旧一级类目降为服饰鞋帽子类目（鞋袜/配饰），产品引用不变；内裤拆到下方 lingerie 子类目
  for (const [slug, namePt, nameZh, sort] of [["calcados-meias", "Calçados e Meias", "鞋袜", 90], ["acessorios", "Acessórios", "配饰", 91]]) {
    catMap[slug] = await db.category.upsert({ where: { slug },
      update: { parentId: catMap["vestuario-calcados"].id, sort },
      create: { slug, namePt, nameZh, sort, parentId: catMap["vestuario-calcados"].id, icon: catIcons[slug] || "🛍️" } });
  }
  const products = [
    // slug, namePt, nameZh, price, agentPrice, cat, colors, featured, sales
    ["meia-poa-renda", "Meia Feminina Cano Médio Poá com Renda - 5 Cores", "女士波点花边中筒袜-5色", 24.9, 12.9, "calcados-meias", ["Preto", "Cinza claro", "Cinza escuro", "Creme"], true, 1280],
    ["meia-listrada-punho", "Meia Feminina Listrada Punho Colorido - 5 Cores", "女士条纹马卡龙袜口袜-5色", 22.9, 11.9, "calcados-meias", ["Bege", "Marrom", "Amarelo", "Rosa", "Azul"], true, 2140],
    ["meia-jacquard-retro", "Meia Feminina Jacquard Retrô Étnica - 7 Cores", "女士复古民族提花袜-7色", 27.9, 14.9, "calcados-meias", ["Marrom", "Cinza", "Creme", "Rosa", "Preto", "Laranja", "Verde sálvia"], true, 960],
    ["meia-laco-bordado", "Meia Feminina Canelada com Laço Bordado - 5 Cores", "女士竖纹蝴蝶结刺绣袜-5色", 21.9, 10.9, "calcados-meias", ["Cinza", "Branco", "Pêssego", "Amarelo claro", "Preto"], false, 730],
    ["meia-basica-unissex", "Meia Básica Unissex Cano Médio - 3 Cores", "基础款中筒袜-3色", 16.9, 8.9, "calcados-meias", ["Cinza", "Preto", "Branco"], false, 3420],
    ["vestido-floral", "Vestido Floral Midi Verão", "夏季碎花连衣裙", 89.9, 49.9, "vestuario-calcados", ["Rosa", "Azul", "Verde"], true, 540],
    ["blusa-basica", "Blusa Básica Algodão Premium", "纯棉基础T恤", 39.9, 21.9, "vestuario-calcados", ["Branco", "Preto", "Bege"], false, 890],
    ["kit-skincare", "Kit Skincare Vitamina C", "维C护肤套装", 79.9, 44.9, "beleza", [], true, 670],
    ["batom-matte", "Batom Matte Longa Duração", "哑光持久口红", 29.9, 15.9, "beleza", ["Vermelho", "Nude", "Rosa"], false, 1120],
    ["organizador-cozinha", "Organizador de Cozinha Multifuncional", "多功能厨房收纳", 49.9, 27.9, "casa", ["Branco", "Cinza"], false, 430],
    ["fone-bluetooth", "Fone Bluetooth Sem Fio com Estojo", "无线蓝牙耳机", 99.9, 59.9, "tecnologia", ["Branco", "Preto"], true, 1580],
    ["bolsa-transversal", "Bolsa Transversal Couro Sintético", "斜挎包", 69.9, 38.9, "acessorios", ["Preto", "Caramelo", "Bege"], false, 380],
    ["garrafa-termica-outdoor", "Garrafa Térmica Outdoor 750ml Inox", "户外保温杯750ml", 59.9, 32.9, "outdoor", ["Verde", "Preto"], true, 420],
    ["mochila-trilha", "Mochila de Trilha Impermeável 25L", "防水登山包25L", 119.9, 69.9, "outdoor", ["Verde", "Cinza"], false, 210],
    ["lanterna-camping", "Lanterna de Camping Recarregável USB", "USB充电露营灯", 44.9, 24.9, "outdoor", [], false, 330],
  ];
  const prodMap = {};
  for (const [slug, namePt, nameZh, price, agentPrice, cat, colors, featured, sales] of products) {
    prodMap[slug] = await db.product.upsert({
      where: { slug },
      update: { imageUrl: `/images/products/${slug}.${slug.startsWith("meia-") ? "jpg" : "svg"}`,
        imagesJson: JSON.stringify([`/images/products/${slug}.${slug.startsWith("meia-") ? "jpg" : "svg"}`]),
        videoUrl: ["meia-poa-renda", "meia-listrada-punho", "meia-jacquard-retro"].includes(slug) ? `/videos/${slug}.mp4` : null },
      create: {
        slug, namePt, nameZh, price, agentPrice, commissionRate: 0.12, stock: 500,
        imageUrl: `/images/products/${slug}.${slug.startsWith("meia-") ? "jpg" : "svg"}`,
        imagesJson: JSON.stringify([`/images/products/${slug}.${slug.startsWith("meia-") ? "jpg" : "svg"}`]),
        videoUrl: ["meia-poa-renda", "meia-listrada-punho", "meia-jacquard-retro"].includes(slug) ? `/videos/${slug}.mp4` : null,
        categoryId: catMap[cat].id, colorsJson: JSON.stringify(colors), sizesJson: JSON.stringify(cat === "vestuario-calcados" ? ["P", "M", "G", "GG"] : []),
        featured, salesCount: sales,
        descPt: `${namePt} — qualidade PEIRUMAN, conforto para o dia todo. Envio rápido para todo o Brasil, troca em até 7 dias. 10% OFF no Pix!`,
        descZh: `${nameZh}——PEIRUMAN 品质，全天舒适。巴西全境快速发货，7天退换，Pix付款9折。`,
      },
    });
  }
  // 管理员：生产必须显式给 ADMIN_PASSWORD，否则拒绝创建（已有管理员不受影响，update 为空）
  if (IS_PROD && !process.env.ADMIN_PASSWORD)
    console.error("[seed] 生产环境未设 ADMIN_PASSWORD：拒绝创建管理员（防默认密码）。请设 ADMIN_PASSWORD 后重跑 seed。");
  else
    await db.user.upsert({ where: { email: "admin@peiruman.com.br" }, update: {},
      create: { email: "admin@peiruman.com.br", name: "Admin PEIRUMAN", role: "admin", passwordHash: hashPassword(process.env.ADMIN_PASSWORD || "admin123") } });
  // 演示代理（已审核，店铺 /loja/demo）：生产仅 SEED_DEMO=1 + DEMO_AGENT_PASSWORD 才建
  let profile = null;
  if (!DEMO_ENABLED) console.log("[seed] 跳过演示代理/演示数据（生产默认关闭；需要时 SEED_DEMO=1 并设 DEMO_AGENT_PASSWORD）");
  if (DEMO_ENABLED) {
    const demoAgent = await db.user.upsert({ where: { email: "agente@peiruman.com.br" }, update: {},
      create: { email: "agente@peiruman.com.br", name: "Agente Demo", role: "agent", passwordHash: hashPassword(process.env.DEMO_AGENT_PASSWORD || "agente123") } });
    profile = await db.agentProfile.upsert({ where: { userId: demoAgent.id }, update: { faceStatus: "passed", faceScore: 96, livenessResult: "passed", agreementVersion: "2026-12-18" },
      create: { userId: demoAgent.id, slug: "demo", storeName: "Loja Demo PEIRUMAN", template: "poster", level: "silver", commissionRate: 0.18, status: "approved", faceStatus: "passed", faceScore: 96, livenessResult: "passed", faceProvider: "manual", agreementVersion: "2026-12-18", pixKey: "agente@peiruman.com.br" } });
    for (const slug of ["meia-listrada-punho", "meia-jacquard-retro", "meia-poa-renda", "fone-bluetooth", "vestido-floral", "kit-skincare"]) {
      const p = prodMap[slug];
      await db.agentProduct.upsert({ where: { agentId_productId: { agentId: profile.id, productId: p.id } },
        update: {}, create: { agentId: profile.id, productId: p.id, sellPrice: p.price } });
    }
  }
  await db.coupon.upsert({ where: { code: "BEMVINDO10" }, update: {}, create: { code: "BEMVINDO10", type: "percent", value: 10, minOrder: 50 } });
  await db.coupon.upsert({ where: { code: "PEIRUMAN20" }, update: {}, create: { code: "PEIRUMAN20", type: "fixed", value: 20, minOrder: 150 } });
  const sections = [
    ["hero", "Estilo e qualidade para todo o Brasil", "巴西本土品牌，全品类好物"],
    ["categories", "Categorias", "品类"],
    ["featured", "Mais vendidos", "爆款推荐"],
    ["banner", "Ofertas da semana: até 10% OFF no Pix", "本周特惠：Pix付款9折"],
    ["new", "Novidades", "新品上市"],
  ];
  // 首页户外类目栏目示例（后台装修可改调用任意类目）
  if ((await db.homepageSection.count({ where: { type: "category", categorySlug: "outdoor" } })) === 0)
    await db.homepageSection.create({ data: { type: "category", categorySlug: "outdoor", titlePt: "Outdoor e aventura", titleZh: "户外精选", sort: 4, visible: true } });
  if ((await db.homepageSection.count()) === 0)
    for (let i = 0; i < sections.length; i++)
      await db.homepageSection.create({ data: { type: sections[i][0], titlePt: sections[i][1], titleZh: sections[i][2], sort: i, visible: true } });
  // 代理招募已移到代理中心 /revenda：清理旧首页 agent 栏目
  await db.homepageSection.deleteMany({ where: { type: "agent" } });
  if ((await db.material.count()) === 0) {
    await db.material.createMany({ data: [
      { titlePt: "Meia listrada - legenda TikTok", titleZh: "条纹袜 TikTok 文案", type: "copy", dailyPick: true,
        contentPt: "Meia sem graça? Olha essas listras! Punho macaron em 5 cores, uma pra cada look da semana. Link na bio! #meialistrada #lookdodia #peiruman",
        contentZh: "袜子太无聊？看这条纹！马卡龙袜口5个颜色，一周一天一双。链接在主页！#peiruman" },
      { titlePt: "Jacquard retrô - legenda", titleZh: "复古提花袜文案", type: "copy", dailyPick: false,
        contentPt: "Mesmo jeans, outro clima! Jacquard retrô em 7 cores, detalhe que parece feito à mão. #meiajacquard #lookretro #peiruman",
        contentZh: "同一条牛仔裤，换个氛围！复古提花7个颜色，细节像手工。#peiruman" },
      { titlePt: "Recrutamento de revendedores", titleZh: "代理招募文案", type: "copy", dailyPick: false,
        contentPt: "Quer vender sem estoque? Na PEIRUMAN você escolhe produtos, compartilha seu link e recebe comissão via Pix. Nós cuidamos da entrega!",
        contentZh: "想零库存卖货？在 PEIRUMAN 选品上架、分享链接、Pix 收佣金，发货我们全包！" },
    ]});
  }
  if ((await db.trainingArticle.count()) === 0) {
    await db.trainingArticle.createMany({ data: [
      { titlePt: "Começando: seus primeiros passos", titleZh: "新手入门：第一步做什么", sort: 1,
        bodyPt: "1) Escolha 5-10 produtos no menu Produtos e clique em Adicionar à loja.\n2) Copie o link da sua loja e compartilhe no WhatsApp e Instagram.\n3) Use os materiais prontos em Materiais.\n4) Quando vender, a PEIRUMAN envia e sua comissão entra na Carteira.",
        bodyZh: "1）在选品市场挑5-10款一键铺货。\n2）复制专属店铺链接分享到 WhatsApp 和 Instagram。\n3）用素材中心的现成文案发帖。\n4）出单后总部代发，佣金进钱包。" },
      { titlePt: "Como precificar e lucrar mais", titleZh: "如何定价赚更多", sort: 2,
        bodyPt: "Seu lucro = (seu preço - custo) + comissão. Use a calculadora de lucro na tela de produtos. Preços muito altos vendem menos; teste 10-20% acima do varejo em produtos exclusivos.",
        bodyZh: "利润=（售价-拿货价）+佣金。用选品页的利润计算器测算。定价太高影响销量，可先按零售价卖，爆款再小幅加价。" },
      { titlePt: "Comissões e saque via Pix", titleZh: "佣金结算与 Pix 提现", sort: 3,
        bodyPt: "Comissão fica pendente até o envio do pedido, depois fica disponível. Solicite saque na Carteira informando sua chave Pix; a loja aprova e paga.",
        bodyZh: "佣金在订单发货后由待结算转可提现。在钱包页填 Pix 键申请提现，商家审核后打款。" },
    ]});
  }
  const settings = { pauseOrders: "0", pauseRegister: "0", commissionWaitDays: "7", withdrawMin: "10", withdrawDailyLimit: "5000", maxDiscountRate: "0.6", pixDiscountPercent: "10", agreementVersion: "2026-12-18", agentPaidPlanEnabled: "0", agentPaidPlanPrice: "49", agentPaidCommissionBonus: "0.02", agentFreeAiQuota: "5", agentPaidAiQuota: "100", agentPaidWithdrawWaitDays: "2", storeName: "PEIRUMAN", announcementPt: "10% OFF no Pix · Frete grátis acima de R$ 99", announcementZh: "Pix付款9折 · 满R$99免邮" };
  for (const [key, value] of Object.entries(settings))
    await db.siteSetting.upsert({ where: { key }, update: {}, create: { key, value } });

  // ===== 代理权限/营销升级演示数据 =====
  const levels = [
    ["bronze", "Bronze", "青铜代理", 0.10, 0.03, 0, "Comissão 10%, loja própria", "佣金10%，专属店铺"],
    ["silver", "Prata", "白银代理", 0.18, 0.03, 1000, "Comissão 18%, preço de custo menor", "佣金18%，拿货价更低"],
    ["gold", "Ouro", "黄金代理", 0.25, 0.05, 5000, "Comissão 25%, menor custo, suporte prioritário", "佣金25%，最低拿货价，优先支持"],
  ];
  for (const [level, namePt, nameZh, commissionRate, teamRate, minSales, benefitsPt, benefitsZh] of levels)
    await db.agentLevelConfig.upsert({ where: { level }, update: { namePt, nameZh, commissionRate, teamRate, minSales, benefitsPt, benefitsZh },
      create: { level, namePt, nameZh, commissionRate, teamRate, minSales, benefitsPt, benefitsZh } });
  // 产品等级价 + 限价（限价=零售价85%，防低价倾销）
  for (const prod of Object.values(prodMap))
    await db.product.update({ where: { id: prod.id }, data: {
      agentPriceSilver: Math.round(prod.agentPrice * 0.92 * 100) / 100,
      agentPriceGold: Math.round(prod.agentPrice * 0.85 * 100) / 100,
      minSellPrice: Math.round(prod.price * 0.85 * 100) / 100 } });
  if (profile) {
  // 演示证件/Pix 以明文种子（存量兼容口径）；正式/演示库种子后跑 prisma/encrypt-cpf-pix.js 加密。
  // 已加密时不回写明文，避免覆盖密文与盲索引不一致。
  await db.agentProfile.update({ where: { id: profile.id }, data: {
    ...(String(profile.document || "").startsWith("enc:v1:") ? {} : { document: "52998224725" }),
    documentType: "cpf", identityStatus: "approved", identitySubmittedAt: new Date(), identityReviewedAt: new Date(),
    customDomain: "loja-demo.peiruman.com.br", domainStatus: "approved", sslStatus: "active", domainRequestedAt: new Date(), domainReviewedAt: new Date(),
    inviteCode: "PM-DEMO01", whatsapp: "5511999999999",
    announcementPt: "Bem-vindo à minha loja! Cupom LOJA10 = 10% OFF 🎁",
    announcementZh: "欢迎来到我的店铺！优惠券 LOJA10 立减10% 🎁" } });
  // 演示子代理（团队成员）
  const subUser = await db.user.upsert({ where: { email: "subagente@peiruman.com.br" }, update: {},
    create: { email: "subagente@peiruman.com.br", name: "Sub Agente Demo", role: "agent", passwordHash: hashPassword(process.env.DEMO_AGENT_PASSWORD || "agente123") } });
  const subProfile = await db.agentProfile.upsert({ where: { userId: subUser.id },
    update: { invitedById: profile.id, documentType: "cnpj", identityStatus: "approved" },
    create: { userId: subUser.id, slug: "demo-sub", storeName: "Loja da Maria", template: "clean", level: "bronze",
      commissionRate: 0.10, status: "approved", invitedById: profile.id, inviteCode: "PM-SUB001",
      document: "11222333000181", documentType: "cnpj", identityStatus: "approved", identitySubmittedAt: new Date(), identityReviewedAt: new Date() } });
  await db.agentProduct.upsert({ where: { agentId_productId: { agentId: subProfile.id, productId: prodMap["meia-basica-unissex"].id } },
    update: {}, create: { agentId: subProfile.id, productId: prodMap["meia-basica-unissex"].id, sellPrice: 16.9 } });
  // 代理自建券 + 活动（已审核通过演示）
  await db.coupon.upsert({ where: { code: "LOJA10" }, update: { agentId: profile.id, status: "approved" },
    create: { code: "LOJA10", type: "percent", value: 10, minOrder: 50, agentId: profile.id, status: "approved", usageLimit: 500 } });
  if ((await db.promotion.count({ where: { agentId: profile.id } })) === 0) {
    await db.promotion.createMany({ data: [
      { agentId: profile.id, type: "full_reduction", titlePt: "R$ 15 OFF acima de R$ 99", titleZh: "满99减15", threshold: 99, discount: 15, status: "approved" },
      { agentId: profile.id, type: "bundle", titlePt: "Kit meias: 3 pares por R$ 59,90", titleZh: "袜子套装3双59.9", bundlePrice: 59.9, status: "approved",
        productIdsJson: JSON.stringify([prodMap["meia-listrada-punho"].id, prodMap["meia-jacquard-retro"].id, prodMap["meia-poa-renda"].id]) },
      { agentId: null, type: "flash", titlePt: "Oferta relâmpago PEIRUMAN", titleZh: "PEIRUMAN 限时秒杀", discount: 0.15, status: "approved",
        productIdsJson: JSON.stringify([prodMap["fone-bluetooth"].id]) },
    ]});
  }
  if ((await db.agentStoreSection.count({ where: { agentId: profile.id } })) === 0)
    await db.agentStoreSection.createMany({ data: [
      { agentId: profile.id, type: "text", titlePt: "Por que comprar comigo?", titleZh: "为什么在我店里买？", sort: 1,
        contentPt: "Produtos originais PEIRUMAN, envio rápido da central, troca em 7 dias e atendimento no WhatsApp.",
        contentZh: "PEIRUMAN 正品，总部快速发货，7天退换，WhatsApp 客服随时找我。" },
      { agentId: profile.id, type: "coupon", titlePt: "Cupons da loja", titleZh: "本店优惠券", sort: 2,
        contentPt: "Use LOJA10 e ganhe 10% OFF em pedidos acima de R$ 50.", contentZh: "用 LOJA10，满50立减10%。" },
    ]});
  if ((await db.agentCustomer.count({ where: { agentId: profile.id } })) === 0)
    await db.agentCustomer.createMany({ data: [
      { agentId: profile.id, name: "Ana Silva", email: "ana@exemplo.com", phone: "5511988887777", tagsJson: JSON.stringify(["VIP", "复购"]), orderCount: 3, totalSpent: 289.7, lastOrderAt: new Date(Date.now() - 5 * 864e5) },
      { agentId: profile.id, name: "Carlos Souza", email: "carlos@exemplo.com", phone: "5521977776666", tagsJson: JSON.stringify(["新客"]), orderCount: 1, totalSpent: 79.9, lastOrderAt: new Date(Date.now() - 40 * 864e5), nextFollowUpAt: new Date() },
    ]});
  if ((await db.linkClick.count({ where: { agentSlug: "demo" } })) === 0) {
    const channels = ["whatsapp", "instagram", "facebook", "tiktok", "google", "direct"];
    const clicks = [];
    for (let i = 0; i < 120; i++) clicks.push({ agentSlug: "demo", channel: channels[i % channels.length], path: "/loja/demo",
      createdAt: new Date(Date.now() - (i % 28) * 864e5) });
    await db.linkClick.createMany({ data: clicks });
  }
  for (const [channel, accountName, accountUrl] of [
    ["whatsapp", "Loja Demo PEIRUMAN", "https://wa.me/5511999999999"],
    ["instagram", "@loja.demo.peiruman", "https://instagram.com/loja.demo.peiruman"],
    ["facebook", "Loja Demo PEIRUMAN", "https://facebook.com/lojademopeiruman"],
    ["tiktok", "@loja.demo.peiruman", "https://tiktok.com/@loja.demo.peiruman"],
    ["google", "Loja Demo PEIRUMAN", "https://g.page/lojademopeiruman"],
  ]) await db.agentChannel.upsert({ where: { agentId_channel: { agentId: profile.id, channel } },
    update: { accountName, accountUrl, status: "bound" }, create: { agentId: profile.id, channel, accountName, accountUrl, status: "bound" } });
  for (const taskKey of ["identity", "list-products", "bind-channel", "domain"])
    await db.agentTaskProgress.upsert({ where: { agentId_taskKey_taskDate: { agentId: profile.id, taskKey, taskDate: "onboarding" } },
      update: {}, create: { agentId: profile.id, taskKey, taskDate: "onboarding" } });
  if ((await db.priceHistory.count({ where: { agentId: profile.id } })) === 0)
    await db.priceHistory.create({ data: { agentId: profile.id, productId: prodMap["meia-listrada-punho"].id, oldPrice: 22.9, newPrice: 24.9, source: "manual" } });
  // 演示订单（近30天，含渠道归因）+ 佣金 + 结算单
  if ((await db.order.count({ where: { code: { startsWith: "DEMO-" } } })) === 0) {
    const demoOrders = [
      ["DEMO-001", "whatsapp", 89.7, 3], ["DEMO-002", "instagram", 129.8, 8], ["DEMO-003", "tiktok", 59.9, 15],
      ["DEMO-004", "google", 199.8, 22], ["DEMO-005", "facebook", 79.9, 27],
    ];
    for (const [code, channel, total, daysAgo] of demoOrders) {
      const o = await db.order.create({ data: { code, agentSlug: "demo", channel, customerName: "Cliente Demo",
        customerEmail: "ana@exemplo.com", addressJson: JSON.stringify({ cep: "01310100", city: "São Paulo", uf: "SP" }),
        subtotal: total, freight: 0, discount: 0, total, paymentMethod: "pix", paymentStatus: "paid", status: "delivered",
        createdAt: new Date(Date.now() - daysAgo * 864e5),
        items: { create: [{ productId: prodMap["meia-listrada-punho"].id, name: prodMap["meia-listrada-punho"].namePt, qty: 2, unitPrice: total / 2 }] } } });
      await db.commission.create({ data: { agentId: profile.id, orderId: o.id, amount: Math.round(total * 0.18 * 100) / 100, status: "available", type: "sale", createdAt: o.createdAt } });
    }
    const period = new Date().toISOString().slice(0, 7);
    await db.settlement.upsert({ where: { agentId_period: { agentId: profile.id, period } }, update: {},
      create: { agentId: profile.id, period, ordersCount: 5, salesAmount: 559.1, commissionAmount: 100.64, status: "settled" } });
  }
  if ((await db.operationLog.count()) === 0)
    await db.operationLog.create({ data: { actorRole: "admin", actorName: "Admin PEIRUMAN", action: "system.seed", detail: "演示数据初始化（含代理价格/营销/CRM/团队）" } });
  } // end if (profile) 演示数据

  // ===== 第一批迁移演示：多规格袜子（包装5双/10双 × 颜色，独立定价库存）=====
  const sock = prodMap["meia-basica-unissex"];
  const dims = [
    { namePt: "Embalagem", nameZh: "包装", values: [{ pt: "5 pares", zh: "5双装" }, { pt: "10 pares", zh: "10双装" }] },
    { namePt: "Cor", nameZh: "颜色", values: [{ pt: "Preto", zh: "黑色" }, { pt: "Branco", zh: "白色" }, { pt: "Cinza", zh: "灰色" }] },
  ];
  await db.product.update({ where: { id: sock.id }, data: { specDimsJson: JSON.stringify(dims) } });
  const skuRows = [
    // sku, 包装pt/zh, 颜色pt/zh, 零售, 供货, 库存
    ["MEIA01-05-PRETO", "5 pares", "5双装", "Preto", "黑色", 39.9, 21.9, 120],
    ["MEIA01-05-BRANCO", "5 pares", "5双装", "Branco", "白色", 39.9, 21.9, 100],
    ["MEIA01-05-CINZA", "5 pares", "5双装", "Cinza", "灰色", 39.9, 21.9, 8],
    ["MEIA01-10-PRETO", "10 pares", "10双装", "Preto", "黑色", 69.9, 38.9, 60],
    ["MEIA01-10-BRANCO", "10 pares", "10双装", "Branco", "白色", 69.9, 38.9, 45],
    ["MEIA01-10-CINZA", "10 pares", "10双装", "Cinza", "灰色", 69.9, 38.9, 30],
  ];
  for (let i = 0; i < skuRows.length; i++) {
    const [skuCode, packPt, packZh, corPt, corZh, price, agentPrice, stock] = skuRows[i];
    const options = [
      { dimPt: "Embalagem", dimZh: "包装", valuePt: packPt, valueZh: packZh },
      { dimPt: "Cor", dimZh: "颜色", valuePt: corPt, valueZh: corZh }];
    const v = await db.productVariant.upsert({ where: { skuCode }, update: {},
      create: { productId: sock.id, skuCode, optionsJson: JSON.stringify(options),
        optionsKey: `Embalagem=${packPt}|Cor=${corPt}`, namePt: `${packPt} · ${corPt}`, nameZh: `${packZh} · ${corZh}`,
        price, agentPrice, agentPriceSilver: Math.round(agentPrice * 0.92 * 100) / 100,
        agentPriceGold: Math.round(agentPrice * 0.85 * 100) / 100, minSellPrice: Math.round(price * 0.85 * 100) / 100,
        stock, lowStockAt: 10, sort: i, barcode: `78900000000${10 + i}` } });
    if ((await db.stockMovement.count({ where: { variantId: v.id } })) === 0)
      await db.stockMovement.create({ data: { productId: sock.id, variantId: v.id, delta: stock, balanceAfter: stock, reason: "init", ref: "seed" } });
    // 演示代理按 SKU 铺货价（零售价）
    if (profile) await db.agentVariantPrice.upsert({ where: { agentId_variantId: { agentId: profile.id, variantId: v.id } },
      update: {}, create: { agentId: profile.id, variantId: v.id, sellPrice: price } });
  }
  if (profile) await db.agentProduct.upsert({ where: { agentId_productId: { agentId: profile.id, productId: sock.id } },
    update: {}, create: { agentId: profile.id, productId: sock.id, sellPrice: sock.price } });
  const agg = await db.productVariant.aggregate({ where: { productId: sock.id, active: true }, _sum: { stock: true } });
  await db.product.update({ where: { id: sock.id }, data: { stock: agg._sum.stock || 0 } });
  // 首页海报默认文案（企业信息留空，后台填了才显示）
  const heroSettings = { heroEyebrowPt: "LOJA OFICIAL / BRASIL", heroEyebrowZh: "官方商店 / 巴西",
    heroTitlePt: "O melhor do seu dia.", heroTitleZh: "让每一天，都过得更好。",
    heroSubPt: "Casa, tecnologia e acessórios para o seu ritmo.", heroSubZh: "家居、科技与配饰，陪伴你的每一种节奏。",
    heroBtnPt: "Explorar coleção", heroBtnZh: "探索系列", heroImageUrl: "/images/hero-poster.jpg" };
  for (const [key, value] of Object.entries(heroSettings))
    await db.siteSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  const banned = [["cura","medico","block","医疗功效宣称违规，改 ajuda no conforto"],["trata","medico","block","医疗宣称违规，改 cuida"],["tratamento","medico","block","改 cuidado diário"],["emagrece","medico","block","减肥功效宣称违规"],["melhor do brasil","absoluto","block","绝对化，改 um dos favoritos"],["100% garantido","absoluto","block","绝对化承诺，改7天退换"],["número 1","absoluto","warn","排名宣称需依据"],["o mais barato","absoluto","warn","最低价宣称需核实"],["réplica","marca","block","仿冒表述违规"],["primeira linha","marca","block","仿冒表述违规"],["治愈","medico","block","改有助于舒缓"],["治疗","medico","block","改调理/护理"],["全网最低","absoluto","block","改限时特惠"],["第一品牌","absoluto","block","删除排名表述"],["100%有效","absoluto","block","删除绝对化承诺"],["高仿","marca","block","仿冒表述违规"],["毒品","proibido","block","违禁品禁止发布"]];
  for (const [word, category, level, suggestion] of banned)
    await db.bannedWord.upsert({ where: { word }, update: { category, level, suggestion }, create: { word, category, level, suggestion } });
// 兴趣电商示例：同一袜子官网多图，演示代理专属封面/标题（店铺差异化）
  await db.product.update({ where: { id: prodMap["meia-listrada-punho"].id },
    data: { imagesJson: JSON.stringify(["/images/products/meia-listrada-punho.jpg"]) } });
  if (profile) await db.agentProduct.updateMany({ where: { agentId: profile.id, productId: prodMap["meia-listrada-punho"].id },
    data: { customCover: "/images/products/meia-listrada-punho.jpg",
      customTitlePt: "Meia listrada da Ana — 5 cores para a semana toda",
      customTitleZh: "Ana 的条纹袜——一周五天不重样",
      customDescPt: "Escolhi essas listras porque combinam com tênis, saia e short. Envio pela central PEIRUMAN!",
      customDescZh: "我选这款条纹袜因为配球鞋、裙子、短裤都好看，总部直发！",
      customImagesJson: JSON.stringify(["/images/products/meia-listrada-punho.jpg"]), materialStatus: "approved" } });

  // 二级类目（发布页级联选择）+ 属性模板（袜子类/通用，后台可维护）
  const subCats = [
    // 3C数码
    ["fones", "Fones de Ouvido", "耳机", "tecnologia", 1], ["computadores", "Computadores", "电脑", "tecnologia", 2],
    ["mouses", "Mouses", "鼠标", "tecnologia", 3], ["teclados", "Teclados", "键盘", "tecnologia", 4],
    ["acessorios-celular", "Acessórios para Celular", "手机配件", "tecnologia", 5], ["caixas-de-som", "Caixas de Som", "音箱", "tecnologia", 6],
    // 服饰鞋帽
    ["roupas-femininas", "Roupas", "服装", "vestuario-calcados", 1], ["vestidos", "Vestidos", "连衣裙", "vestuario-calcados", 2],
    ["calcas-femininas", "Calças", "裤子", "vestuario-calcados", 3], ["lingerie", "Calcinhas e Roupa Íntima", "内裤内衣", "vestuario-calcados", 4],
    ["calcados-femininos", "Calçados Femininos", "女鞋", "vestuario-calcados", 5], ["meias-femininas", "Meias Femininas", "女士袜子", "vestuario-calcados", 6],
    ["meias-masculinas", "Meias Masculinas", "男士袜子", "vestuario-calcados", 7], ["bolsas", "Bolsas", "包包", "vestuario-calcados", 8],
    ["tenis", "Tênis", "运动鞋", "vestuario-calcados", 9],
    // 美妆个护
    ["skincare", "Skincare", "护肤", "beleza", 1], ["maquiagem", "Maquiagem", "彩妆", "beleza", 2],
    ["cabelos", "Cabelos", "头发护理", "beleza", 3], ["corpo-e-banho", "Corpo e Banho", "身体洗护", "beleza", 4],
    ["perfumes", "Perfumes", "香水", "beleza", 5],
    // 家居生活
    ["cozinha", "Cozinha", "厨房用品", "casa", 1], ["organizacao", "Organização", "收纳整理", "casa", 2],
    ["decoracao", "Decoração", "家居装饰", "casa", 3], ["cama-e-banho", "Cama e Banho", "床品浴室", "casa", 4],
    ["limpeza", "Limpeza", "清洁用品", "casa", 5],
    // 运动户外
    ["camping", "Camping", "露营", "outdoor", 1], ["fitness", "Fitness", "健身器材", "outdoor", 2],
    ["ciclismo", "Ciclismo", "骑行", "outdoor", 3], ["pesca", "Pesca", "钓鱼", "outdoor", 4],
    ["vestuario-esportivo", "Vestuário Esportivo", "运动服饰", "outdoor", 5],
    // 母婴用品
    ["fraldas", "Fraldas", "纸尿裤", "mae-bebe", 1], ["alimentacao-bebe", "Alimentação do Bebê", "辅食奶粉", "mae-bebe", 2],
    ["roupas-bebe", "Roupas de Bebê", "婴儿服装", "mae-bebe", 3], ["brinquedos", "Brinquedos", "玩具", "mae-bebe", 4],
    ["carrinhos-e-cadeirinhas", "Carrinhos e Cadeirinhas", "推车座椅", "mae-bebe", 5],
  ];
  for (const [slug, namePt, nameZh, parentSlug, sort] of subCats) {
    const parent = catMap[parentSlug] || await db.category.findUnique({ where: { slug: parentSlug } });
    if (parent) catMap[slug] = await db.category.upsert({ where: { slug },
      update: { namePt, nameZh, sort, parentId: parent.id },
      create: { slug, namePt, nameZh, sort, parentId: parent.id, icon: catIcons[parentSlug] || "🛍️" } });
  }
  const opt = pairs => pairs.map(([pt, zh]) => ({ pt, zh }));
  const attrTemplates = [
    ["calcados-meias", "Atributos de meias", "袜子属性", [
      { key: "brand", labelPt: "Marca", labelZh: "品牌", type: "select", required: true, options: opt([["PEIRUMAN","PEIRUMAN"],["Sem marca","无品牌"],["Outra","其他"]]) },
      { key: "packType", labelPt: "Tipo de pacote (Pack Type)", labelZh: "包装类型 Pack Type", type: "select", options: opt([["Pacote fechado","整包"],["Unitário","单双"],["Kit promocional","促销套装"],["Caixa presente","礼盒"]]) },
      { key: "origin", labelPt: "País de origem", labelZh: "产地 Country of Origin", type: "select", options: opt([["Brasil","巴西"],["China","中国"],["Outro","其他"]]) },
      { key: "material", labelPt: "Material", labelZh: "材质 Material", type: "multi", max: 5, options: opt([["Algodão","棉"],["Poliéster","聚酯纤维"],["Elastano","氨纶"],["Poliamida","锦纶"],["Lã","羊毛"],["Microfibra","超细纤维"]]) },
      { key: "socksLength", labelPt: "Comprimento (Socks Length)", labelZh: "袜长 Socks Length", type: "select", options: opt([["Cano curto","短筒"],["Cano médio","中筒"],["Cano longo","长筒"],["Over knee","过膝"],["Invisível","隐形袜"]]) },
      { key: "socksType", labelPt: "Tipo (Socks Type)", labelZh: "袜型 Socks Type", type: "select", options: opt([["Casual","休闲"],["Esportiva","运动"],["Social","商务"],]) },
      { key: "packQty", labelPt: "Quantidade da embalagem", labelZh: "包装数量", type: "number" },
      { key: "packSize", labelPt: "Tamanho do pacote (Pack Size)", labelZh: "包装尺寸 Pack Size", type: "text" },
      { key: "custom", labelPt: "Produto personalizado", labelZh: "是否定制 Custom Product", type: "select", options: opt([["Não","否"],["Sim","是"]]) },
      { key: "model", labelPt: "Modelo", labelZh: "型号 Model（自由填写）", type: "text" },
    ]],
    ["generic", "Atributos gerais", "通用属性", [
      { key: "brand", labelPt: "Marca", labelZh: "品牌", type: "select", required: true, options: opt([["PEIRUMAN","PEIRUMAN"],["Sem marca","无品牌"],["Outra","其他"]]) },
      { key: "origin", labelPt: "País de origem", labelZh: "产地", type: "select", options: opt([["Brasil","巴西"],["China","中国"],["Outro","其他"]]) },
      { key: "material", labelPt: "Material", labelZh: "材质", type: "multi", max: 5, options: opt([["Algodão","棉"],["Poliéster","聚酯纤维"],["Plástico","塑料"],["Metal","金属"],["Madeira","木质"],["Vidro","玻璃"]]) },
      { key: "warranty", labelPt: "Garantia", labelZh: "保修", type: "select", options: opt([["Sem garantia","无保修"],["30 dias","30天"],["90 dias","90天"],["1 ano","1年"]]) },
      { key: "custom", labelPt: "Produto personalizado", labelZh: "是否定制", type: "select", options: opt([["Não","否"],["Sim","是"]]) },
    ]],
  ];
  for (const [categorySlug, namePt, nameZh, fields] of attrTemplates)
    await db.attributeTemplate.upsert({ where: { categorySlug }, update: {},
      create: { categorySlug, namePt, nameZh, fieldsJson: JSON.stringify(fields) } });
  const sockCat = await db.category.findUnique({ where: { slug: "meias-femininas" } });
  if (sockCat) await db.product.updateMany({ where: { slug: { in: ["meia-poa-renda","meia-listrada-punho","meia-jacquard-retro","meia-laco-bordado"] } }, data: { categoryId: sockCat.id } });
  await db.product.updateMany({ where: { descPt: { contains: "Preço de exemplo" } }, data: {} }).catch(() => {});
  console.log(IS_PROD
    ? "Seed concluído ✓（生产：管理员/演示代理按 ADMIN_PASSWORD/SEED_DEMO 守卫处理，密码不打印）"
    : "Seed concluído ✓ 管理员 admin@peiruman.com.br / admin123 ；演示代理 agente@peiruman.com.br / agente123（仅本地，上线前改密码！）");
}
main().finally(() => db.$disconnect());

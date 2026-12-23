// 代理营销落地页 /parceiros 配置：存 SiteSetting key=parceirosConfig（JSON，无 DB 结构变更）。
// 后台「代理落地页」可编辑文案/图片/视频/评价/FAQ 与模块显隐排序；未配置时用下方默认文案。
// 默认文案只写已确认事实（巴西本地发货/总部代发/圣保罗发货），不编造工厂、仓库面积、
// 代理数量、收入等数字；评价默认为隐藏的示例文案，须替换为真实评价后再开启。

export const PARCEIROS_MODULES = [
  "hero", "mode", "advantages", "categories", "strength",
  "calculator", "video", "testimonials", "faq", "cta",
] as const;
export type ParceirosModule = (typeof PARCEIROS_MODULES)[number];

export const PARCEIROS_MODULE_LABELS: Record<ParceirosModule, string> = {
  hero: "主海报 + 注册按钮",
  mode: "模式介绍 + 四步开店",
  advantages: "优势（无需囤货/总部代发/独立商城/一件铺货）",
  categories: "商品分类 + 代理商城演示",
  strength: "实力展示（本地发货/总部代发）",
  calculator: "佣金计算器 + 结算规则",
  video: "教学视频",
  testimonials: "代理评价（默认隐藏，填真实评价后再开）",
  faq: "FAQ + WhatsApp 咨询",
  cta: "申请 / 登录 / 代理后台入口",
};

export interface ParceirosItem { titlePt: string; titleZh: string; descPt: string; descZh: string }
export interface ParceirosFaq { qPt: string; qZh: string; aPt: string; aZh: string }
export interface ParceirosTestimonial { namePt: string; nameZh: string; textPt: string; textZh: string }

export interface ParceirosConfig {
  heroEyebrowPt: string; heroEyebrowZh: string;
  heroTitlePt: string; heroTitleZh: string;
  heroSubPt: string; heroSubZh: string;
  heroBtnPt: string; heroBtnZh: string;
  heroImageUrl: string;
  modeTitlePt: string; modeTitleZh: string;
  modeTextPt: string; modeTextZh: string;
  advantages: ParceirosItem[];
  strengthTitlePt: string; strengthTitleZh: string;
  strengthTextPt: string; strengthTextZh: string;
  strengthImageUrl: string;
  strengthPoints: ParceirosItem[];
  videos: string[];
  testimonials: ParceirosTestimonial[];
  faq: ParceirosFaq[];
  modules: { id: ParceirosModule; visible: boolean }[];
}

export const DEFAULT_PARCEIROS_CONFIG: ParceirosConfig = {
  heroEyebrowPt: "PEIRUMAN · Programa de Parceiros",
  heroEyebrowZh: "PEIRUMAN · 代理合作计划",
  heroTitlePt: "Venda sem estoque. A gente entrega.",
  heroTitleZh: "零囤货卖货，总部代发。",
  heroSubPt: "Abra sua loja PEIRUMAN, escolha os produtos com um clique e compartilhe com seus clientes. Nós cuidamos do estoque, do envio e do pós-venda — você recebe comissão a cada venda.",
  heroSubZh: "开通你的 PEIRUMAN 专属商城，一键选品铺货，分享给客户即可。库存、发货、售后由总部负责，你按每笔成交拿佣金。",
  heroBtnPt: "Quero ser parceiro",
  heroBtnZh: "我要成为代理",
  heroImageUrl: "",
  modeTitlePt: "Como funciona",
  modeTitleZh: "合作模式",
  modeTextPt: "Você vende pela sua própria loja PEIRUMAN, com seu link e sua identidade. O cliente paga na loja, a PEIRUMAN separa e envia o pedido a partir de São Paulo, e a sua comissão cai na sua carteira para saque via Pix.",
  modeTextZh: "你在自己的 PEIRUMAN 商城里卖货，用自己的链接和店铺形象。客户在商城付款，总部从圣保罗拣货发货，你的佣金进入钱包，可通过 Pix 提现。",
  advantages: [
    { titlePt: "Sem estoque", titleZh: "无需囤货",
      descPt: "Você não compra mercadoria antes de vender: sem capital parado e sem risco de encalhe.",
      descZh: "不用先买货再卖，不占资金，也没有压货风险。" },
    { titlePt: "Envio pela PEIRUMAN", titleZh: "总部代发",
      descPt: "Separação, embalagem e postagem por nossa conta, com envio local a partir de São Paulo.",
      descZh: "拣货、打包、寄出全部由总部负责，圣保罗本地发货。" },
    { titlePt: "Sua loja própria", titleZh: "独立商城",
      descPt: "Loja com seu nome, seu logo e seu link exclusivo para divulgar onde quiser.",
      descZh: "拥有自己的店铺名、Logo 和专属链接，随处推广。" },
    { titlePt: "Produtos com um clique", titleZh: "一件铺货",
      descPt: "Escolha do catálogo PEIRUMAN e publique na sua loja com um clique, já com fotos e descrição.",
      descZh: "从 PEIRUMAN 商品库一键选品上架，图片描述现成可用。" },
  ],
  strengthTitlePt: "Envio local, direto de São Paulo",
  strengthTitleZh: "巴西本地发货，圣保罗直发",
  strengthTextPt: "Os pedidos da sua loja são separados e enviados pela PEIRUMAN a partir de São Paulo, para todo o Brasil. Você não precisa guardar estoque, embalar caixas nem ir aos Correios: vende, acompanha pelo painel e recebe a comissão.",
  strengthTextZh: "你店铺的订单由 PEIRUMAN 总部在圣保罗拣货发货，配送全巴西。你不用存货、不用打包、不用跑邮局：负责卖货，在后台看订单，佣金到账提现。",
  strengthImageUrl: "",
  strengthPoints: [
    { titlePt: "Envio a partir de São Paulo", titleZh: "圣保罗发货",
      descPt: "Postagem local no Brasil, sem espera de importação para o seu cliente.",
      descZh: "巴西本地寄出，客户不用等跨境物流。" },
    { titlePt: "Estoque e separação por nossa conta", titleZh: "库存拣货总部负责",
      descPt: "A PEIRUMAN mantém o estoque e prepara cada pedido da sua loja.",
      descZh: "库存与每单拣货打包都由总部完成。" },
    { titlePt: "Acompanhe pelo painel", titleZh: "后台跟踪订单",
      descPt: "Pedidos, comissões e saques ficam visíveis no seu painel de parceiro.",
      descZh: "订单、佣金、提现都在代理后台一目了然。" },
  ],
  videos: [],
  // 示例评价：默认隐藏（见 modules），后台替换为真实评价并开启模块后才展示
  testimonials: [
    { namePt: "[Exemplo] Nome do parceiro", nameZh: "【示例】代理姓名",
      textPt: "[Exemplo — substitua no painel por um depoimento real antes de publicar.]",
      textZh: "【示例——发布前请在后台替换为真实代理评价。】" },
  ],
  faq: [
    { qPt: "Preciso investir ou comprar estoque para começar?", qZh: "开始需要投资或囤货吗？",
      aPt: "Não. O cadastro de parceiro é gratuito e você não precisa comprar estoque: os produtos são enviados pela PEIRUMAN a cada venda da sua loja.",
      aZh: "不需要。代理注册免费，也不用囤货：你店铺的每笔订单都由总部代发。" },
    { qPt: "Como e quando recebo minha comissão?", qZh: "佣金怎么结算、什么时候能提现？",
      aPt: "A comissão de cada pedido fica disponível para saque 7 dias após a entrega ao cliente e pode ser sacada via Pix, respeitado o valor mínimo de saque vigente. Se o pedido for devolvido ou reembolsado, a comissão correspondente é estornada.",
      aZh: "每笔订单佣金在客户签收 7 天后可提现，通过 Pix 提现（需达到当期最低提现额）。订单退货或退款时，对应佣金会扣回。" },
    { qPt: "Quem envia o produto e cuida da troca?", qZh: "谁负责发货和退换货？",
      aPt: "A PEIRUMAN separa e envia os pedidos a partir de São Paulo e cuida do pós-venda conforme a política de trocas da loja. Você acompanha tudo pelo painel.",
      aZh: "总部从圣保罗拣货发货，并按商城退换政策处理售后，你在后台跟踪即可。" },
    { qPt: "Preciso ter CNPJ?", qZh: "必须有 CNPJ 吗？",
      aPt: "Não necessariamente: você pode se cadastrar como pessoa física (CPF) ou como empresa (CNPJ). A aprovação passa por verificação de identidade, para segurança de todos.",
      aZh: "不一定：可以用个人 CPF 或公司 CNPJ 注册。审核需通过实名验证，保障双方安全。" },
    { qPt: "Como começo a vender?", qZh: "怎么开始卖货？",
      aPt: "Faça o cadastro de parceiro, aguarde a aprovação, personalize sua loja, escolha os produtos com um clique e compartilhe seu link no WhatsApp e nas redes sociais.",
      aZh: "注册代理账号 → 等待审核通过 → 装修店铺 → 一键选品铺货 → 把链接分享到 WhatsApp 和社交平台即可开卖。" },
  ],
  modules: PARCEIROS_MODULES.map(id => ({ id, visible: id !== "testimonials" })),
};

const str = (v: unknown, fallback: string, max = 600) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback;
const strOrEmpty = (v: unknown, max = 1000) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function parseItems(v: unknown, fallback: ParceirosItem[], maxItems: number): ParceirosItem[] {
  if (!Array.isArray(v)) return fallback;
  const out = v.slice(0, maxItems).map((raw: any, i: number) => ({
    titlePt: str(raw?.titlePt, fallback[i]?.titlePt || "", 120),
    titleZh: str(raw?.titleZh, fallback[i]?.titleZh || "", 120),
    descPt: str(raw?.descPt, fallback[i]?.descPt || "", 400),
    descZh: str(raw?.descZh, fallback[i]?.descZh || "", 400),
  })).filter(it => it.titlePt || it.titleZh);
  return out.length ? out : fallback;
}

// 解析后台保存的 JSON（容错：坏数据/缺字段一律回退默认，绝不让落地页挂掉）
export function parseParceirosConfig(raw: string | null | undefined): ParceirosConfig {
  const d = DEFAULT_PARCEIROS_CONFIG;
  let c: any = null;
  try { c = raw ? JSON.parse(raw) : null; } catch { c = null; }
  if (!c || typeof c !== "object") return structuredClone(d);
  const modules: { id: ParceirosModule; visible: boolean }[] = [];
  if (Array.isArray(c.modules)) {
    for (const m of c.modules) {
      const id = m?.id as ParceirosModule;
      if ((PARCEIROS_MODULES as readonly string[]).includes(id) && !modules.some(x => x.id === id))
        modules.push({ id, visible: m.visible !== false });
    }
  }
  for (const m of d.modules) if (!modules.some(x => x.id === m.id)) modules.push({ ...m });
  return {
    heroEyebrowPt: str(c.heroEyebrowPt, d.heroEyebrowPt, 120),
    heroEyebrowZh: str(c.heroEyebrowZh, d.heroEyebrowZh, 120),
    heroTitlePt: str(c.heroTitlePt, d.heroTitlePt, 160),
    heroTitleZh: str(c.heroTitleZh, d.heroTitleZh, 160),
    heroSubPt: str(c.heroSubPt, d.heroSubPt),
    heroSubZh: str(c.heroSubZh, d.heroSubZh),
    heroBtnPt: str(c.heroBtnPt, d.heroBtnPt, 60),
    heroBtnZh: str(c.heroBtnZh, d.heroBtnZh, 60),
    heroImageUrl: strOrEmpty(c.heroImageUrl),
    modeTitlePt: str(c.modeTitlePt, d.modeTitlePt, 120),
    modeTitleZh: str(c.modeTitleZh, d.modeTitleZh, 120),
    modeTextPt: str(c.modeTextPt, d.modeTextPt),
    modeTextZh: str(c.modeTextZh, d.modeTextZh),
    advantages: parseItems(c.advantages, d.advantages, 8),
    strengthTitlePt: str(c.strengthTitlePt, d.strengthTitlePt, 160),
    strengthTitleZh: str(c.strengthTitleZh, d.strengthTitleZh, 160),
    strengthTextPt: str(c.strengthTextPt, d.strengthTextPt),
    strengthTextZh: str(c.strengthTextZh, d.strengthTextZh),
    strengthImageUrl: strOrEmpty(c.strengthImageUrl),
    strengthPoints: parseItems(c.strengthPoints, d.strengthPoints, 6),
    videos: Array.isArray(c.videos)
      ? c.videos.map((v: unknown) => strOrEmpty(v)).filter((v: string) => parceirosVideoEmbed(v)).slice(0, 6)
      : [],
    testimonials: Array.isArray(c.testimonials) && c.testimonials.length
      ? c.testimonials.slice(0, 12).map((raw: any) => ({
          namePt: strOrEmpty(raw?.namePt, 80), nameZh: strOrEmpty(raw?.nameZh, 80),
          textPt: strOrEmpty(raw?.textPt, 500), textZh: strOrEmpty(raw?.textZh, 500),
        })).filter((t: ParceirosTestimonial) => t.textPt || t.textZh)
      : structuredClone(d.testimonials),
    faq: Array.isArray(c.faq) && c.faq.length
      ? c.faq.slice(0, 15).map((raw: any, i: number) => ({
          qPt: str(raw?.qPt, d.faq[i]?.qPt || "", 200), qZh: str(raw?.qZh, d.faq[i]?.qZh || "", 200),
          aPt: str(raw?.aPt, d.faq[i]?.aPt || "", 800), aZh: str(raw?.aZh, d.faq[i]?.aZh || "", 800),
        })).filter((f: ParceirosFaq) => f.qPt || f.qZh)
      : structuredClone(d.faq),
    modules,
  };
}

export function serializeParceirosConfig(c: ParceirosConfig): string {
  return JSON.stringify(parseParceirosConfig(JSON.stringify(c)));
}

// 教学视频链接校验：只接受 YouTube（转 nocookie 嵌入）或 mp4/webm 直链（https 或站内路径），
// 其它域名一律拒绝，避免后台误填任意 iframe。
export function parceirosVideoEmbed(url: string): { kind: "youtube" | "file"; src: string } | null {
  const u = (url || "").trim();
  if (!u) return null;
  if (u.startsWith("/") && !u.startsWith("//")) {
    return /\.(mp4|webm)(\?.*)?$/i.test(u) ? { kind: "file", src: u } : null;
  }
  let parsed: URL;
  try { parsed = new URL(u); } catch { return null; }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  const ytId = (id: string | null) => (id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null);
  if (host === "youtu.be") {
    const id = ytId(parsed.pathname.slice(1));
    return id ? { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (["www.youtube.com", "youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(host)) {
    const id = ytId(parsed.searchParams.get("v")) ||
      ytId(parsed.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] || null);
    return id ? { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (/\.(mp4|webm)$/i.test(parsed.pathname)) return { kind: "file", src: u };
  return null;
}

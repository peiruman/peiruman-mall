// 首页商品卡展示口径（大站式：单品大图 + 短标题）。
// Shopee 导入品的主图多为多色拼贴图、标题是长尾关键词堆叠，直接上首页显得杂乱；
// 这里只改首页卡片的展示选图与标题，不改商品数据本身（详情页仍是完整标题/图集）。
import { parseImages } from "./media";
import { fixPtSpecText } from "./specText";

// 优先单品图：颜色规格的实物图（单色，多为上脚/单品图）> 图集第 2 张（通常为上脚生活图）
// > 任意规格图 > 主图拼贴。仅对 Shopee 导入品做此启发式，商家自己上传的主图永远优先尊重。
export function homeCardImage(p: any): string | undefined {
  const images = parseImages(p);
  const imported = String(p?.slug || "").startsWith("shopee-")
    || images.some(u => u.includes("susercontent.com"));
  if (!imported) return images[0] || p?.imageUrl;
  let specImgs: { label: string; image: string }[] = [];
  try {
    const dims = Array.isArray(p.specDims) ? p.specDims : JSON.parse(p.specDimsJson || "[]");
    const dim = dims.find((d: any) => /cor|color/i.test(d.namePt || "") || /颜色/.test(d.nameZh || ""))
      || dims.find((d: any) => (d.values || []).some((v: any) => v.image));
    specImgs = (dim?.values || []).filter((v: any) => v.image)
      .map((v: any) => ({ label: String(v.pt || v.zh || ""), image: v.image }));
  } catch {}
  // 干净的单色选项（排除随机/混色/套装数量类选项，其图多为拼贴或整包）
  const clean = specImgs.find(v => v.image !== p.imageUrl
    && !/aleat|sortid|mistur|variad|cores|colorid|kit|pack|tipo|\d|\+/i.test(v.label));
  if (clean) return clean.image;
  const worn = images.find((u, i) => i > 0 && u.includes("susercontent.com"));
  if (worn) return worn;
  return specImgs.find(v => v.image !== p.imageUrl)?.image || images[0] || p?.imageUrl;
}

const BASES: [RegExp, string][] = [
  [/\bcalcinhas?\b/i, "Calcinha"], [/\bcuecas?\b/i, "Cueca"], [/\bmeias?\b/i, "Meia"],
  [/\bsoquetes?\b/i, "Soquete"], [/\bsand[áa]lias?\b/i, "Sandália"], [/\bsuti[ãa]s?\b/i, "Sutiã"],
  [/\bcamisetas?\b/i, "Camiseta"], [/\bcal[çc]as?\b/i, "Calça"], [/\bvestidos?\b/i, "Vestido"],
  [/\bshorts?\b/i, "Short"], [/\bbermudas?\b/i, "Bermuda"], [/\bt[êe]nis\b/i, "Tênis"],
  [/\bchinelos?\b/i, "Chinelo"], [/\btops?\b/i, "Top"],
];
// 卖点词（按优先级取舍，输出时保持原文出现顺序）；数字越小越优先保留
const DESCRIPTORS: [RegExp, number][] = [
  [/\bletra\s+[a-z]\b/i, 1], [/\bcano\s+(m[ée]dio|alto|baixo|curto)\b/i, 2],
  [/\binvis[íi]vel\b/i, 2], [/\bsem\s+costura\b/i, 2], [/\bantiderrapante\b/i, 3],
  [/\balgod[ãa]o\b/i, 3], [/\bcanelad[ao]s?\b/i, 3], [/\bjacquard\b/i, 3],
  [/\bice\s+silk\b/i, 3], [/\btanga\b/i, 3], [/\bfio\s+dental\b/i, 3],
  [/\bcintura\s+(alta|baixa|v)\b/i, 4], [/\brenda\b/i, 4], [/\bpo[áa]\b/i, 4],
  [/\bla[çc]os?\b/i, 4], [/\bbordad[ao]s?\b/i, 4], [/\blistrad[ao]s?\b/i, 4],
  [/\bestampa\w*\b/i, 4], [/\bretr[ôo]\b/i, 4], [/\bn[ãa]o\s+marca\b/i, 5],
  [/\bseda\b/i, 4], [/\bbiqu[íi]ni\b/i, 4], [/\basa\s+delta\b/i, 4],
  [/\bcorte\s+(a\s+)?laser\b/i, 5], [/\brespir[áa]vel\b/i, 5], [/\banti-?odor\b/i, 5],
  [/\bcompress[ãa]o\b/i, 5], [/\bt[ée]rmic[ao]s?\b/i, 5], [/\bsapatilha\b/i, 5],
];
const titleCase = (s: string) => s.split(" ").map((w, i) =>
  i > 0 && /^(de|da|do|e|com|para|sem|a|o)$/i.test(w) ? w.toLowerCase()
    : w.length === 1 ? w.toUpperCase()
    : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
const singular = (s: string) => s.replace(/(canelad|bordad|listrad|estampad|t[ée]rmic)([ao])s\b/gi, "$1$2")
  .replace(/\bla[çc]os\b/gi, "Laço");

// 短标题：品类 + 性别 + 2~3 个卖点词（如「Meia Algodão Cano Médio Letra C」），
// 去掉 Kit 数量、颜色罗列和长尾词。无法识别品类时按词截断兜底。
export function shortProductTitle(name: string, zh = false): string {
  const raw = fixPtSpecText(name || "");
  if (zh && /[\u4e00-\u9fff]/.test(raw)) {
    const clean = raw.replace(/kit\s*[\d\s\/\-]*/gi, "").replace(/\s{2,}/g, " ").trim();
    return clean.length > 16 ? clean.slice(0, 16).replace(/[，、\-·\s]+$/, "") : clean;
  }
  const base = BASES.find(([re]) => re.test(raw));
  if (base) {
    const gender = /\bfeminin[ao]s?\b/i.test(raw) ? "Feminina"
      : /\bmasculin[ao]s?\b/i.test(raw) ? "Masculina"
      : /\bunissex\b/i.test(raw) ? "Unissex" : "";
    const found = DESCRIPTORS.flatMap(([re, prio]) => {
      const m = raw.match(re);
      return m ? [{ text: singular(titleCase(m[0])), prio, at: m.index ?? 0 }] : [];
    }).filter((d, i, a) => a.findIndex(x => x.text === d.text) === i);
    // 先按优先级选能塞进 40 字的卖点，再按原文顺序排
    const picked: typeof found = [];
    for (const d of [...found].sort((a, b) => a.prio - b.prio || a.at - b.at)) {
      const trial = [base[1], gender, ...[...picked, d].sort((a, b) => a.at - b.at).map(x => x.text)]
        .filter(Boolean).join(" ");
      if (trial.length <= 40 || picked.length < 2) picked.push(d);
      if (picked.length >= 3) break;
    }
    let out = [base[1], gender, ...picked.sort((a, b) => a.at - b.at).map(x => x.text)]
      .filter(Boolean).join(" ");
    if (out.length > 40 && gender) out = out.replace(` ${gender}`, ""); // 太长先舍性别，保卖点
    if (out.split(" ").length >= 3) return out;
  }
  // 兜底：去 Kit/数量/逗号后长尾，按词截到 40 字
  let s = raw.split(/[,;|]/)[0]
    .replace(/^\s*kit\s+(?:\d+(?:\s*(?:\/|-|ou|e)\s*\d+)*\s*)?(?:pares|unidades|pe[çc]as)?\s*/i, "")
    .replace(/^(.{12,}?)\bkit\b.*$/i, "$1")
    .replace(/\b\d+(?:\s*(?:\/|-|ou|e)\s*\d+)*\s*(pares|unidades|pe[çc]as|itens)?\b/gi, "")
    .replace(/\s{2,}/g, " ").trim();
  if (s.length > 40) s = s.slice(0, 41).replace(/\s+\S*$/, "").trim();
  return titleCase(s.replace(/\s+(de|da|do|e|com|para|sem)$/i, ""));
}

// 套装单件价：从最低价规格的数量装维度解析件数（如 Pares por kit=6），
// 算出每双/每件价格，让顾客直接看到组合装优势。无数量装或件数<=1 时返回 null，不编造。
export function packUnitInfo(p: any, displayPrice: number): { count: number; unitPrice: number; nounPt: string; nounZh: string } | null {
  if (!displayPrice || displayPrice <= 0) return null;
  const namePt = String(p?.namePt || "");
  const isPair = /\b(meias?|soquetes?)\b/i.test(namePt);
  let count = 0;
  const variants = Array.isArray(p?.variants) ? p.variants : [];
  const parsed = variants.flatMap((v: any) => {
    let opts: any[] = [];
    try { opts = typeof v.optionsJson === "string" ? JSON.parse(v.optionsJson || "[]") : (v.options || []); } catch {}
    const dim = opts.find((o: any) => /pares|quantidade|kit|unidades|pe[çc]as|embalagem/i.test(o.dimPt || "")
      || /数量|套装|包装/.test(o.dimZh || ""));
    if (!dim) return [];
    const n = parseInt(String(dim.valuePt || dim.valueZh || ""), 10);
    return n > 1 && v.price > 0 ? [{ price: v.price, count: n }] : [];
  });
  if (parsed.length) {
    // 与卡片展示价（最低规格价）对应的那一档套装
    const match = parsed.reduce((best: any, x: any) =>
      Math.abs(x.price - displayPrice) < Math.abs(best.price - displayPrice) ? x : best, parsed[0]);
    count = match.count;
  } else {
    // 无规格数据时只认标题里单一明确的 Kit N pares/unidades（多档 6/9/12 不猜）
    const m = namePt.match(/\bkit\s*(?:com\s*)?(\d+)\s*(pares|unidades|pe[çc]as)\b(?!\s*(?:\/|ou|e)\s*\d)/i);
    if (m && !/\bkit\b[^.]*\d+\s*(?:\/|ou)\s*\d+/i.test(namePt)) count = parseInt(m[1], 10);
  }
  if (!count || count <= 1) return null;
  return { count, unitPrice: displayPrice / count,
    nounPt: isPair ? "par" : "peça", nounZh: isPair ? "双" : "件" };
}

// 卡通/占位插画识别：种子演示品的 SVG 插画与 placeholder 不上首页、不做分类封面；
// 无真实图时前台用品牌渐变+文字，不编造图片。商品数据本身不删。
export function isIllustrationImage(url?: string | null): boolean {
  const s = String(url || "").trim().toLowerCase().split(/[?#]/)[0];
  return !s || s.endsWith(".svg") || s.includes("/images/placeholder");
}
export function hasRealCardImage(p: any): boolean {
  return !isIllustrationImage(homeCardImage(p)) || !isIllustrationImage(p?.imageUrl);
}

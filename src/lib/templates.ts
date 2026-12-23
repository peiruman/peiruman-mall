// 代理店铺 10 套大气模板：配色 + 版式，代理后台模板库预览一键切换
export interface StoreTemplate {
  id: string; nameZh: string; namePt: string; descZh: string; descPt: string;
  bg: string; fg: string; accent: string; accentFg: string; soft: string;
  layout: "poster" | "center" | "banner" | "minimal";
}
export const STORE_TEMPLATES: StoreTemplate[] = [
  { id: "emerald", nameZh: "深绿高级", namePt: "Verde Premium", descZh: "深绿海报+金色点缀，品牌感最强", descPt: "Verde profundo com dourado, marca forte",
    bg: "#0a2e22", fg: "#ffffff", accent: "#d8b98a", accentFg: "#0a2e22", soft: "#f7f1e5", layout: "poster" },
  { id: "blackgold", nameZh: "黑金奢华", namePt: "Preto & Ouro", descZh: "黑底金字，高端礼品氛围", descPt: "Preto e ouro, clima de luxo",
    bg: "#0b0b0f", fg: "#f5e7c6", accent: "#c9a227", accentFg: "#0b0b0f", soft: "#17171d", layout: "poster" },
  { id: "minimal", nameZh: "极简白", namePt: "Branco Minimalista", descZh: "大量留白，清爽百搭", descPt: "Muito respiro, limpo e versátil",
    bg: "#ffffff", fg: "#111827", accent: "#0f3d2e", accentFg: "#ffffff", soft: "#f6f6f4", layout: "minimal" },
  { id: "ocean", nameZh: "海洋蓝", namePt: "Azul Oceano", descZh: "深海蓝渐变，清凉可信", descPt: "Azul profundo, fresco e confiável",
    bg: "#073763", fg: "#ffffff", accent: "#38bdf8", accentFg: "#073763", soft: "#e8f3fb", layout: "banner" },
  { id: "orange", nameZh: "暖橙活力", namePt: "Laranja Vibrante", descZh: "暖橙大标题，促销冲量", descPt: "Laranja quente, feito para vender",
    bg: "#ea580c", fg: "#ffffff", accent: "#fde68a", accentFg: "#7c2d12", soft: "#fff4e8", layout: "banner" },
  { id: "pink", nameZh: "粉色少女", namePt: "Rosa Delicado", descZh: "柔粉+玫瑰金，美妆女装首选", descPt: "Rosa suave, ideal para beleza e moda",
    bg: "#fdf2f5", fg: "#831843", accent: "#ec4899", accentFg: "#ffffff", soft: "#fff7fa", layout: "center" },
  { id: "retro", nameZh: "复古棕", namePt: "Marrom Retrô", descZh: "大地棕+米色，复古质感", descPt: "Tons terrosos com textura retrô",
    bg: "#3e2a1e", fg: "#f3e7cf", accent: "#c98a4b", accentFg: "#2a1a10", soft: "#f7efe3", layout: "poster" },
  { id: "tech", nameZh: "科技灰", namePt: "Cinza Tech", descZh: "深灰+电光蓝，数码科技感", descPt: "Grafite e azul elétrico, clima tech",
    bg: "#111827", fg: "#e5e7eb", accent: "#22d3ee", accentFg: "#082f3a", soft: "#1f2937", layout: "banner" },
  { id: "fresh", nameZh: "清新绿", namePt: "Verde Fresh", descZh: "薄荷绿+白，自然清新", descPt: "Verde menta e branco, natural",
    bg: "#ecfdf3", fg: "#14532d", accent: "#16a34a", accentFg: "#ffffff", soft: "#f4fbf6", layout: "center" },
  { id: "festival", nameZh: "节日红", namePt: "Vermelho Festivo", descZh: "大红+金黄，节日大促氛围", descPt: "Vermelho e dourado para grandes datas",
    bg: "#b91c1c", fg: "#ffffff", accent: "#fbbf24", accentFg: "#7f1d1d", soft: "#fef2f2", layout: "banner" },
];
const LEGACY: Record<string, string> = { poster: "emerald", clean: "minimal", promo: "festival" };
export const templateById = (id?: string | null): StoreTemplate =>
  STORE_TEMPLATES.find(t => t.id === (LEGACY[id || ""] || id)) || STORE_TEMPLATES[0];
export const isTemplateId = (id?: string | null) => STORE_TEMPLATES.some(t => t.id === id);

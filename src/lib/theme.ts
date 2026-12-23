// 全站主题：商家后台系统设置切换，前台+商家后台+代理后台同步（CSS 变量，见 globals.css [data-theme]）
// 原三套 + 9 套知名独立站风格（仅配色/版式感觉，品牌文案图片自有）
export const THEMES = [
  { id: "emerald", nameZh: "深墨绿 + 香槟金 + 米白", namePt: "Verde escuro + dourado champanhe",
    descZh: "推荐：与品牌海报一致，高级不刺眼", swatches: ["#123b2f", "#c9a86a", "#f7f3ea"] },
  { id: "navy", nameZh: "藏青 + 金 + 白", namePt: "Azul-marinho + dourado",
    descZh: "商务稳重，适合全品类", swatches: ["#0f2a44", "#c9a86a", "#ffffff"] },
  { id: "mono", nameZh: "黑白灰极简 + 金", namePt: "Preto, branco e cinza + dourado",
    descZh: "大牌官网感，克制冷静", swatches: ["#111111", "#b08d4f", "#fafafa"] },
  { id: "amaro", nameZh: "AMARO 风 · 黑白时装", namePt: "Estilo AMARO",
    descZh: "黑白极简女装标杆，米色点缀直角", swatches: ["#111111", "#c8b8a2", "#f6f2ec"] },
  { id: "reserva", nameZh: "Reserva 风 · 藏青红", namePt: "Estilo Reserva",
    descZh: "藏青品牌感+红色点缀，男装休闲", swatches: ["#14264c", "#d22630", "#f4f6fa"] },
  { id: "farm", nameZh: "FARM 风 · 热带印花", namePt: "Estilo FARM Rio",
    descZh: "热带绿+珊瑚橙，圆润活泼", swatches: ["#0e6b4f", "#ff7a59", "#fff6ec"] },
  { id: "granado", nameZh: "Granado 风 · 百年药妆", namePt: "Estilo Granado",
    descZh: "深绿+古金+奶油，衬线复古", swatches: ["#1d4a38", "#b9975b", "#f7f1e3"] },
  { id: "insider", nameZh: "Insider 风 · 科技黑白", namePt: "Estilo Insider",
    descZh: "纯黑白科技感，胶囊按钮全大写", swatches: ["#000000", "#737373", "#f5f5f5"] },
  { id: "pantys", nameZh: "Pantys 风 · 柔粉", namePt: "Estilo Pantys",
    descZh: "柔粉肤色，圆润亲和女性向", swatches: ["#b76e79", "#e8b4b8", "#fdf3f2"] },
  { id: "allbirds", nameZh: "Allbirds 风 · 大地自然", namePt: "Estilo Allbirds",
    descZh: "鼠尾草绿+大地米，自然极简", swatches: ["#5b7553", "#d9c7a7", "#f4f1e8"] },
  { id: "gymshark", nameZh: "Gymshark 风 · 运动黑", namePt: "Estilo Gymshark",
    descZh: "运动黑+青绿点缀，力量感", swatches: ["#16181d", "#00b8a9", "#f2f3f5"] },
  { id: "glossier", nameZh: "Glossier 风 · 淡粉美妆", namePt: "Estilo Glossier",
    descZh: "淡粉白净，大圆角干净页面", swatches: ["#d96c7b", "#f3c6cd", "#fff7f7"] },
] as const;
export type ThemeId = typeof THEMES[number]["id"];
export function normalizeTheme(v?: string | null): ThemeId {
  return THEMES.some(t => t.id === v) ? (v as ThemeId) : "navy";
}

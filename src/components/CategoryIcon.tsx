// 类目 SVG 图标集：后台类目 icon 字段存 key（如 shirt/phone），旧 emoji 值按映射兼容
export const CATEGORY_ICON_KEYS = ["shirt", "phone", "tent", "home", "beauty", "bag", "baby", "sock", "tag", "grid", "sport", "game", "kitchen", "pet", "car", "leaf"] as const;
const EMOJI_TO_KEY: Record<string, string> = { "👗": "shirt", "🧦": "sock", "💄": "beauty", "🏠": "home", "📱": "phone", "👜": "bag", "🏕️": "tent", "🏕": "tent", "⚽": "sport", "🧸": "baby", "🐾": "pet", "🍳": "kitchen", "💪": "sport", "🎮": "game", "🚗": "car", "🌿": "leaf", "🛍️": "grid", "🛍": "grid", "🩲": "shirt", "🍼": "baby" };
const SLUG_TO_KEY: Record<string, string> = { "vestuario-calcados": "shirt", "moda-feminina": "shirt", tecnologia: "phone", outdoor: "tent", casa: "home", beleza: "beauty", acessorios: "bag", "mae-bebe": "baby", "calcados-meias": "sock", lingerie: "shirt" };
export function categoryIconKey(icon?: string | null, slug?: string | null) {
  const v = (icon || "").trim();
  if ((CATEGORY_ICON_KEYS as readonly string[]).includes(v)) return v;
  return EMOJI_TO_KEY[v] || SLUG_TO_KEY[slug || ""] || "grid";
}
export default function CategoryIcon({ icon, slug, size = 22 }: { icon?: string | null; slug?: string | null; size?: number }) {
  const key = categoryIconKey(icon, slug);
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (key) {
    case "shirt": return <svg {...p}><path d="M8 3L3 7l2 3 2-1v12h10V9l2 1 2-3-5-4a4 4 0 0 1-8 0z" /></svg>;
    case "phone": return <svg {...p}><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></svg>;
    case "tent": return <svg {...p}><path d="M12 4L2.5 20h19L12 4z" /><path d="M12 12l-3.5 8h7L12 12z" /></svg>;
    case "home": return <svg {...p}><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V21h13V9.5" /><path d="M9.5 21v-6h5v6" /></svg>;
    case "beauty": return <svg {...p}><path d="M9 21h6v-7H9zM10 14V8l4-3v9" /><path d="M9 11h6" /></svg>;
    case "bag": return <svg {...p}><path d="M5 8h14l-1 13H6L5 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>;
    case "baby": return <svg {...p}><circle cx="12" cy="8" r="4" /><path d="M6 21c0-3.3 2.7-6 6-6s6 2.7 6 6" /></svg>;
    case "sock": return <svg {...p}><path d="M8 3h7v8l4 4a4 4 0 0 1-6 5l-5-5z" /><path d="M8 7h7" /></svg>;
    case "tag": return <svg {...p}><path d="M3.5 3.5H12l8.5 8.5-8.5 8.5L3.5 12z" /><circle cx="8" cy="8" r="1.6" /></svg>;
    case "sport": return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7l3 2.2-1.1 3.6h-3.8L9 9.2zM12 3v4M21 12h-6M3 12h6" /></svg>;
    case "game": return <svg {...p}><rect x="2.5" y="7" width="19" height="10" rx="5" /><path d="M8 10v4M6 12h4" /><circle cx="16" cy="10.5" r="0.6" fill="currentColor" /><circle cx="18" cy="13.5" r="0.6" fill="currentColor" /></svg>;
    case "kitchen": return <svg {...p}><path d="M4 10h16v3a8 8 0 0 1-16 0z" /><path d="M2 10h20M9 6c0-1.5 6-1.5 6 0" /></svg>;
    case "pet": return <svg {...p}><circle cx="7" cy="8" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="17" cy="8" r="2" /><path d="M12 12c3.5 0 6 2.6 6 5.2 0 2-1.6 3.3-3.6 3-1-.2-3.8-.2-4.8 0-2 .3-3.6-1-3.6-3C6 14.6 8.5 12 12 12z" /></svg>;
    case "car": return <svg {...p}><path d="M4 16l1.5-6A2 2 0 0 1 7.5 8.5h9A2 2 0 0 1 18.5 10L20 16" /><path d="M3 16h18v4h-2.5M3 20h2.5" /><circle cx="7.5" cy="18" r="1.6" /><circle cx="16.5" cy="18" r="1.6" /></svg>;
    case "leaf": return <svg {...p}><path d="M5 19C5 10 11 4 20 4c0 9-6 15-15 15z" /><path d="M5 19c2-6 6-10 11-12" /></svg>;
    default: return <svg {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>;
  }
}

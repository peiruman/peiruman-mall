// 首页四个固定产品分区的顺序：后台「首页装修」可上下移动，存 siteSetting homeSectionOrder。
// 默认按商家 2026-12-21 要求：新品 → 热销 → 内裤 → 袜子。
export const HOME_SECTION_KEYS = ["new", "hot", "underwear", "socks"] as const;
export type HomeSectionKey = (typeof HOME_SECTION_KEYS)[number];
export const HOME_SECTION_LABELS: Record<HomeSectionKey, string> = {
  new: "新品上市",
  hot: "热卖产品",
  underwear: "内裤精选",
  socks: "袜子精选",
};
export function parseHomeSectionOrder(raw?: string | null): HomeSectionKey[] {
  const seen = new Set<string>();
  const out: HomeSectionKey[] = [];
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const key = part.trim().toLowerCase();
    if ((HOME_SECTION_KEYS as readonly string[]).includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key as HomeSectionKey);
    }
  }
  for (const key of HOME_SECTION_KEYS) if (!seen.has(key)) out.push(key);
  return out;
}

// 首页海报段顺序/隐藏：综合 → 服饰 → 电子 → 户外 → 活动 → 代理招募，
// 后台「首页装修」可上下移动、显示/隐藏，存 homePosterOrder / homePosterHidden。
export const HOME_POSTER_KEYS = ["brand", "moda", "tech", "outdoor", "activity", "agent"] as const;
export type HomePosterKey = (typeof HOME_POSTER_KEYS)[number];
export const HOME_POSTER_LABELS: Record<HomePosterKey, string> = {
  brand: "综合（已由模块配置管理）",
  moda: "服饰专题（已移除，首页不再展示）",
  tech: "科技专题（已移除，首页不再展示）",
  outdoor: "户外专题（已移除，首页不再展示）",
  activity: "本周特惠海报 + 推荐商品",
  agent: "代理合作（已由模块配置管理）",
};
export function parseHomePosterOrder(raw?: string | null): HomePosterKey[] {
  const seen = new Set<string>();
  const out: HomePosterKey[] = [];
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const key = part.trim().toLowerCase();
    if ((HOME_POSTER_KEYS as readonly string[]).includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key as HomePosterKey);
    }
  }
  for (const key of HOME_POSTER_KEYS) if (!seen.has(key)) out.push(key);
  return out;
}
export function parseHomePosterHidden(raw?: string | null): Set<HomePosterKey> {
  const out = new Set<HomePosterKey>();
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const key = part.trim().toLowerCase();
    if ((HOME_POSTER_KEYS as readonly string[]).includes(key)) out.add(key as HomePosterKey);
  }
  return out;
}

// 首页模块级配置（第二轮）：hero/品类入口/购物保障/商品选项卡/四大专题/代理/其他栏目/真人实拍/视频
// 后台「首页装修」可排序+隐藏，存 SiteSetting homeModuleConfig（JSON，无 DB 结构变更）。
// 未配置时从旧 homePosterOrder 推导，保留商家已排的顺序（brand 展开为 hero+品类+保障+选项卡，
// moda/tech/outdoor/activity 合并为双列专题组 topics，位置取四者中最靠前的一个）。
export const HOME_MODULE_KEYS = ["hero", "categories", "trust", "tabs", "topics", "brand", "agent", "video", "extra", "reallife"] as const;
export type HomeModuleKey = (typeof HOME_MODULE_KEYS)[number];
export const HOME_MODULE_LABELS: Record<HomeModuleKey, string> = {
  hero: "主海报 Hero", categories: "品类入口", trust: "购物保障（紧凑图标）",
  tabs: "商品选项卡（新品/热卖/内裤/袜子）", topics: "本周特惠（活动海报 + 推荐商品）",
  brand: "品牌卡（与代理卡并排，隐藏则代理卡通栏）", agent: "代理卡（与品牌卡并排，隐藏则品牌卡通栏）", extra: "其他栏目（下方栏目管理新增的）", reallife: "真人实拍", video: "视频种草",
};
export type HomeModuleConfig = { order: HomeModuleKey[]; hidden: HomeModuleKey[] };
const isModuleKey = (k: string): k is HomeModuleKey => (HOME_MODULE_KEYS as readonly string[]).includes(k);
export function parseHomeModuleConfig(raw?: string | null, legacyOrder?: string | null, legacyHidden?: string | null): HomeModuleConfig {
  try {
    const j = JSON.parse(String(raw || ""));
    if (j && Array.isArray(j.order)) {
      const order: HomeModuleKey[] = [];
      for (const k of j.order) if (isModuleKey(k) && !order.includes(k)) order.push(k);
      // 新增模块（如 brand）旧配置里没有：插到代理合作前，而不是堆到页尾
      for (const k of HOME_MODULE_KEYS) if (!order.includes(k)) {
        const ai = order.indexOf("agent");
        if (k === "brand" && ai >= 0) order.splice(ai, 0, k); else order.push(k);
      }
      const hidden: HomeModuleKey[] = Array.isArray(j.hidden) ? [...new Set(j.hidden.filter(isModuleKey))] as HomeModuleKey[] : [];
      return { order, hidden };
    }
  } catch {}
  const order: HomeModuleKey[] = [];
  const push = (k: HomeModuleKey) => { if (!order.includes(k)) order.push(k); };
  for (const key of parseHomePosterOrder(legacyOrder)) {
    if (key === "brand") { push("hero"); push("categories"); push("trust"); push("tabs"); }
    else if (key === "agent") { push("brand"); push("agent"); }
    else push("topics");
  }
  push("brand"); push("agent"); push("video"); push("extra"); push("reallife");
  const legacyH = parseHomePosterHidden(legacyHidden);
  const hidden: HomeModuleKey[] = [];
  if (legacyH.has("brand")) hidden.push("hero", "categories", "trust", "tabs");
  if (legacyH.has("agent")) hidden.push("agent");
  return { order, hidden };
}
export function serializeHomeModuleConfig(cfg: HomeModuleConfig): string {
  const order = cfg.order.filter(isModuleKey);
  for (const k of HOME_MODULE_KEYS) if (!order.includes(k)) order.push(k);
  return JSON.stringify({ order, hidden: [...new Set(cfg.hidden.filter(isModuleKey))] });
}

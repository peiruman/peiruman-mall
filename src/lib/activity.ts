// 本周特惠自主配置（SiteSetting activityConfig JSON，无 DB 变更）
// 未配置/未选商品时前台用自动特惠逻辑；设了起止时间则未开始/已到期自动隐藏。
export type ActivityConfig = { productIds: string[]; count: number; startAt: string; endAt: string; bgImageUrl: string; discountPercent: number };
export function parseActivityConfig(raw: string | undefined | null): ActivityConfig {
  const d: ActivityConfig = { productIds: [], count: 12, startAt: "", endAt: "", bgImageUrl: "", discountPercent: 0 };
  try {
    const o = JSON.parse(raw || "{}");
    if (Array.isArray(o.productIds)) d.productIds = [...new Set(o.productIds.filter((x: any) => typeof x === "string" && x).slice(0, 60))] as string[];
    const n = Number(o.count); if (Number.isFinite(n)) d.count = Math.min(24, Math.max(1, Math.round(n)));
    for (const k of ["startAt", "endAt"] as const) if (typeof o[k] === "string" && o[k] && !Number.isNaN(Date.parse(o[k]))) d[k] = o[k];
    if (typeof o.bgImageUrl === "string") d.bgImageUrl = o.bgImageUrl.slice(0, 500);
    const dp = Number(o.discountPercent); if (Number.isFinite(dp)) d.discountPercent = Math.min(90, Math.max(0, Math.round(dp * 100) / 100));
  } catch {}
  return d;
}
export function activityInWindow(cfg: ActivityConfig, now = Date.now()): boolean {
  if (cfg.startAt && now < Date.parse(cfg.startAt)) return false;
  if (cfg.endAt && now > Date.parse(cfg.endAt)) return false;
  return true;
}

// 活动商品判定：后台勾选了商品→只认勾选的；未勾选→自动特惠品（划线价>售价）。
// 折扣与展示/报价共用此判定，保证首页特惠价与结账价一致；到期/未开始自动失效恢复原价。
export function isActivityProduct(cfg: ActivityConfig, p: any): boolean {
  if (!p) return false;
  if (cfg.productIds.length) return cfg.productIds.includes(p.id);
  return p.compareAtPrice != null && p.compareAtPrice > p.price;
}
export function activityDiscountActive(cfg: ActivityConfig, now = Date.now()): boolean {
  return cfg.discountPercent > 0 && activityInWindow(cfg, now);
}
const r2 = (n: number) => Math.round(n * 100) / 100;
// 展示价变换：售价/规格价按活动折扣下调，原售价作划线价（已有更高划线价保留）
export function applyActivityDiscount(p: any, cfg: ActivityConfig): any {
  if (!activityDiscountActive(cfg) || !isActivityProduct(cfg, p)) return p;
  const f = 1 - cfg.discountPercent / 100;
  const variants = Array.isArray(p.variants) ? p.variants.map((v: any) => ({ ...v, price: r2(v.price * f) })) : p.variants;
  const origBase = Array.isArray(p.variants) && p.variants.length ? Math.min(...p.variants.map((v: any) => v.price)) : p.price;
  return { ...p, price: r2(p.price * f), variants, compareAtPrice: Math.max(p.compareAtPrice || 0, origBase) };
}

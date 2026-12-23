export function parseImages(p: any): string[] {
  let arr: string[] = [];
  try { arr = JSON.parse(p?.imagesJson || "[]"); } catch {}
  // 只显示本商品图：过滤首页海报/全局横幅等串入图集的宣传图
  const all = [p?.imageUrl, ...arr].filter((u: any) => u && !/hero-poster|home-banner|category-cover/i.test(String(u)));
  return [...new Set(all)].slice(0, 9);
}

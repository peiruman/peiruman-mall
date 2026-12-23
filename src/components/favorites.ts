"use client";
// 收藏（本地存储，免登录可用；登录后在「我的账户-收藏」查看）
export type FavItem = { slug: string; name: string; price: number; imageUrl: string };
export function getFavs(): FavItem[] { try { return JSON.parse(localStorage.getItem("pm_favs") || "[]"); } catch { return []; } }
export function isFav(slug: string) { return getFavs().some(f => f.slug === slug); }
export function toggleFav(item: FavItem): boolean {
  const favs = getFavs();
  const exists = favs.some(f => f.slug === item.slug);
  const next = exists ? favs.filter(f => f.slug !== item.slug) : [item, ...favs].slice(0, 100);
  localStorage.setItem("pm_favs", JSON.stringify(next));
  window.dispatchEvent(new Event("pm-favs"));
  return !exists;
}
// 最近浏览
export function pushRecent(item: FavItem) {
  try {
    const cur: FavItem[] = JSON.parse(localStorage.getItem("pm_recent") || "[]");
    const next = [item, ...cur.filter(f => f.slug !== item.slug)].slice(0, 12);
    localStorage.setItem("pm_recent", JSON.stringify(next));
  } catch {}
}
export function getRecent(): FavItem[] { try { return JSON.parse(localStorage.getItem("pm_recent") || "[]"); } catch { return []; } }

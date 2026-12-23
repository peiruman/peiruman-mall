"use client";
export type CartItem = { productId: string; slug: string; name: string; price: number; qty: number; color?: string; size?: string; imageUrl: string; agentSlug?: string; channel?: string; variantId?: string; variantName?: string; skuCode?: string; stock?: number };
export function getCart(): CartItem[] { try { return JSON.parse(localStorage.getItem("pm_cart") || "[]"); } catch { return []; } }
export function setCart(items: CartItem[]) { localStorage.setItem("pm_cart", JSON.stringify(items)); window.dispatchEvent(new Event("pm-cart")); }
export function addToCart(item: CartItem) {
  const cart = getCart();
  // 合并键含 agentSlug：同一商品不同代理店铺分开计价/归因，不串价
  const found = cart.find(c => c.productId === item.productId && c.variantId === item.variantId && c.color === item.color && c.size === item.size
    && (c.agentSlug || "") === (item.agentSlug || ""));
  if (found) {
    found.qty += item.qty;
    if (item.stock != null) found.stock = item.stock;
    if (found.stock != null && found.stock > 0) found.qty = Math.min(found.qty, found.stock);
    found.price = item.price;
  } else cart.push(item.stock != null && item.stock > 0 ? { ...item, qty: Math.min(item.qty, item.stock) } : item);
  setCart(cart);
}

"use client";
import { useEffect } from "react";
import { setCart } from "@/components/cart";
// 弃购挽回 / 草稿付款链接落地：恢复购物车+预填信息后进结账
export default function RestoreCart({ items, token, kind, discount, prefill }: any) {
  useEffect(() => {
    setCart(items);
    if (kind === "draft") {
      sessionStorage.setItem("pm_draft_token", token);
      sessionStorage.setItem("pm_draft_discount", String(discount || 0));
    } else sessionStorage.setItem("pm_abandoned_token", token);
    if (prefill && (prefill.name || prefill.email)) {
      try {
        const saved = JSON.parse(localStorage.getItem("pm_address") || "{}");
        localStorage.setItem("pm_address", JSON.stringify({ ...saved, ...prefill }));
      } catch {}
    }
    location.href = "/checkout";
  }, []);
  return <div className="max-w-xl mx-auto px-4 py-20 text-center">
    <div className="text-5xl">🛒</div>
    <p className="mt-4 font-bold">Restaurando seu carrinho... / 正在恢复购物车…</p>
  </div>;
}

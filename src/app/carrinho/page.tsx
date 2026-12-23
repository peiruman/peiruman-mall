"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getCart, setCart, CartItem } from "@/components/cart";
import { brl, pixPrice, freightByCep } from "@/lib/utils";
import { useFreeShippingThreshold, usePixDiscountPercent } from "@/components/PixDiscountProvider";
import { formatPixDiscountPercent, pixDiscountZhLabel } from "@/lib/pixDiscount";

export default function CartPage() {
  const pixDiscountPercent = usePixDiscountPercent();
  const freeShippingThreshold = useFreeShippingThreshold();
  const [items, setItems] = useState<CartItem[]>([]);
  const [recs, setRecs] = useState<any[]>([]);
  const [cep, setCep] = useState(""); const [freight, setFreight] = useState<number | null>(null);
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  useEffect(() => {
    const cart = getCart(); setItems(cart);
    fetch(`/api/recommend?exclude=${cart.map(i => i.slug).join(",")}`).then(r => r.json()).then(d => setRecs(d.products || [])).catch(() => {});
  }, []);
  const update = (next: CartItem[]) => { setItems(next); setCart(next); };
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const progress = freeShippingThreshold > 0 ? Math.min(100, subtotal / freeShippingThreshold * 100) : 0;
  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-black">{zh ? "购物车" : "Carrinho"}</h1>
      <div className="mt-4 bg-cream rounded-2xl p-4">
        <p className="text-sm">{freeShippingThreshold <= 0 ? (zh ? "运费结账页按 CEP 计算" : "Frete calculado pelo CEP no checkout") : subtotal >= freeShippingThreshold ? (zh ? "已免邮 🎉" : "Você ganhou frete grátis 🎉") : (zh ? `再买 ${brl(freeShippingThreshold - subtotal)} 免邮` : `Faltam ${brl(freeShippingThreshold - subtotal)} para frete grátis`)}</p>
        <div className="mt-2 h-2 bg-white rounded-full overflow-hidden"><div className="h-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>
      </div>
      {items.length === 0 ? <div className="py-14 text-center">
        <div className="text-6xl">🛒</div>
        <p className="mt-4 text-gray-500">{zh ? "购物车是空的，去看看热销好物吧。" : "Seu carrinho está vazio. Veja os mais vendidos!"}</p>
        <Link href="/produtos" className="inline-block mt-4 bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "去逛逛" : "Ver produtos"}</Link>
      </div> : <>
        <div className="mt-6 space-y-3">
          {items.map((i, idx) => (
            <div key={idx} className="flex gap-3 border rounded-2xl p-3 items-center">
              <img src={i.imageUrl} alt="" className="w-16 h-20 object-cover rounded-xl bg-cream" />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm line-clamp-2">{i.name}</div>
                <div className="text-xs text-gray-400">{[i.variantName, i.color, i.size].filter(Boolean).join(" · ")}</div>
                <div className="font-black text-brand">{brl(i.price * i.qty)}</div>
              </div>
              <div className="flex items-center gap-2">
                <button className="w-8 h-8 border rounded-full" onClick={() => update(items.map((x, j) => j === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}>−</button>
                <span className="w-6 text-center">{i.qty}</span>
                <button className="w-8 h-8 border rounded-full disabled:opacity-40" disabled={i.stock != null && i.qty >= i.stock}
                  onClick={() => update(items.map((x, j) => j === idx ? { ...x, qty: x.stock != null ? Math.min(x.stock, x.qty + 1) : x.qty + 1 } : x))}>+</button>
                {i.stock != null && i.qty >= i.stock && <span className="text-[11px] text-red-600 font-bold">{zh ? `库存上限 ${i.stock}` : `máx. ${i.stock}`}</span>}
              </div>
              <button className="text-red-500 text-sm" onClick={() => update(items.filter((_, j) => j !== idx))}>✕</button>
            </div>))}
        </div>
        <div className="mt-6 border rounded-2xl p-5 space-y-1 text-sm">
          <div className="flex justify-between"><span>{zh ? "小计" : "Subtotal"}</span><span>{brl(subtotal)}</span></div>
          {pixDiscountPercent > 0 && <div className="flex justify-between text-green-700 font-bold"><span>{zh ? pixDiscountZhLabel(pixDiscountPercent) : `No Pix (-${formatPixDiscountPercent(pixDiscountPercent)}%)`}</span><span>{brl(pixPrice(subtotal, pixDiscountPercent))}</span></div>}
          <div className="flex gap-2 pt-2">
            <input value={cep} onChange={e => setCep(e.target.value)} placeholder={zh ? "输入CEP估算运费" : "CEP para estimar frete"} className="border rounded-full px-4 py-2 flex-1 min-w-0 text-sm" />
            <button onClick={() => setFreight(freightByCep(cep, subtotal, freeShippingThreshold))} className="bg-gray-900 text-white px-4 rounded-full text-sm font-bold">{zh ? "计算" : "Calcular"}</button>
          </div>
          {freight !== null && <p className="text-sm">{zh ? "运费估算" : "Frete estimado"}: <b>{freight === 0 ? (zh ? "免邮 🎉" : "Grátis 🎉") : brl(freight)}</b></p>}
          <p className="text-xs text-gray-400">🎟️ {zh ? "有优惠券？结账时输入使用。" : "Tem cupom? Aplique no checkout."}</p>
        </div>
        <Link href="/checkout" className="block mt-5 bg-brand text-white text-center font-bold py-4 rounded-full">{zh ? "去结账" : "Finalizar compra"}</Link>
      </>}
      {recs.length > 0 && <section className="mt-12">
        <h2 className="text-xl font-black mb-4">{zh ? "凑单推荐 · 热销好物" : "Complete seu pedido"}</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {recs.map((r: any) => (
            <Link key={r.slug} href={`/produto/${r.slug}`} className="bg-white border rounded-2xl overflow-hidden hover:shadow-md transition">
              <img src={r.imageUrl} alt="" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={e => { const el = e.currentTarget; if (!el.src.endsWith("/images/placeholder.svg")) el.src = "/images/placeholder.svg"; }} className="w-full aspect-[4/5] object-cover bg-cream" />
              <div className="p-3">
                <div className="text-xs line-clamp-2 min-h-[2rem]">{zh ? r.nameZh : r.namePt}</div>
                <div className="font-black text-brand">{brl(pixPrice(r.price, pixDiscountPercent))}{pixDiscountPercent > 0 && <> <span className="text-[10px] text-green-700">Pix</span></>}</div>
              </div>
            </Link>))}
        </div>
      </section>}
    </div>
  );
}

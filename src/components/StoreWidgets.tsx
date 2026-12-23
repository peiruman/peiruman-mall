"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getRecent, FavItem } from "./favorites";
import { brl, pixPrice } from "@/lib/utils";
import { usePixDiscountPercent } from "./PixDiscountProvider";

// Newsletter 订阅条（首页）
export function NewsletterForm({ lang }: { lang: string }) {
  const zh = lang === "zh";
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const submit = async (e: any) => {
    e.preventDefault();
    const r = await fetch("/api/newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, lang, source: "home" }) });
    const d = await r.json();
    setMsg(d.ok ? (zh ? "订阅成功！优惠第一时间通知你 🎉" : "Inscrição confirmada! 🎉") : (d.error || "Erro"));
    if (d.ok) setEmail("");
  };
  return (
    <section className="bg-brand text-white mt-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 text-center">
        <h2 className="text-2xl sm:text-3xl font-black">{zh ? "订阅优惠，第一时间抢好价" : "Receba ofertas exclusivas"}</h2>
        <p className="mt-2 text-white/75 text-sm">{zh ? "黑五、圣诞大促和新品上架，邮件通知你。随时可退订。" : "Black Friday, Natal e lançamentos direto no seu e-mail. Cancele quando quiser."}</p>
        <form onSubmit={submit} className="mt-6 flex max-w-md mx-auto gap-2">
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Seu e-mail"
            className="flex-1 min-w-0 rounded-full px-5 py-3 text-gray-900 outline-none" />
          <button className="bg-gold text-brand font-black px-6 py-3 rounded-full">{zh ? "订阅" : "Assinar"}</button>
        </form>
        {msg && <p className="mt-3 text-sm font-bold">{msg}</p>}
        <p className="mt-3 text-[11px] text-white/50">{zh ? "订阅即同意隐私政策（LGPD），我们不会出售你的数据。" : "Ao assinar, você concorda com a Política de Privacidade (LGPD)."}</p>
      </div>
    </section>
  );
}

// 最近浏览（本地记录，详情页写入）
export function RecentlyViewed({ lang, excludeSlug }: { lang: string; excludeSlug?: string }) {
  const pixDiscountPercent = usePixDiscountPercent();
  const zh = lang === "zh";
  const [items, setItems] = useState<FavItem[]>([]);
  useEffect(() => { setItems(getRecent().filter(i => i.slug !== excludeSlug)); }, [excludeSlug]);
  if (!items.length) return null;
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <h2 className="text-xl sm:text-2xl font-black mb-4">{zh ? "最近浏览" : "Vistos recentemente"}</h2>
      <div className="pm-rail flex gap-3 overflow-x-auto pb-2">
        {items.map(i => (
          <Link key={i.slug} href={`/produto/${i.slug}`} className="shrink-0 w-36 bg-white border rounded-2xl overflow-hidden hover:shadow-md transition">
            <img src={i.imageUrl} alt="" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={e => { const el = e.currentTarget; if (!el.src.endsWith("/images/placeholder.svg")) el.src = "/images/placeholder.svg"; }} className="w-full h-36 object-cover bg-cream" />
            <div className="p-2.5">
              <div title={i.name} className="text-xs line-clamp-2 min-h-[2rem] break-words">{i.name}</div>
              <div className="font-black text-brand text-sm">{brl(pixPrice(i.price, pixDiscountPercent))}{pixDiscountPercent > 0 && <> <span className="text-[10px] text-green-700">Pix</span></>}</div>
            </div>
          </Link>))}
      </div>
    </section>
  );
}

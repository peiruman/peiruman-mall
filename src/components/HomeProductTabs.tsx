"use client";
// Insider 式首页选项卡：BEST-SELLERS / MASCULINO / FEMININO 那种大字下划线 Tab，
// 下方商品多排网格（一共12个，桌面4列x3排、手机2列），底部黑色胶囊按钮跳对应列表页。
import Link from "next/link";
import { useState } from "react";
import ProductCard from "./ProductCard";

export type HomeTab = { key: string; label: string; href: string; cta: string; products: any[] };

export default function HomeProductTabs({ tabs, lang }: { tabs: HomeTab[]; lang: string }) {
  const usable = tabs.filter(t => t.products.length > 0);
  const [active, setActive] = useState(0);
  if (!usable.length) return null;
  const tab = usable[Math.min(active, usable.length - 1)];
  return (
    <section className="bg-white">
      <div className="flex items-end justify-start gap-6 overflow-x-auto px-4 pt-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:justify-center sm:gap-10 sm:px-8 sm:pt-8 lg:px-12">
        {usable.map((t, i) => (
          <button key={t.key} onClick={() => setActive(i)}
            aria-pressed={i === active}
            className={`shrink-0 whitespace-nowrap border-b-[3px] pb-2 text-base font-extrabold uppercase tracking-[0.06em] transition sm:text-xl ${
              i === active ? "border-neutral-950 text-neutral-950" : "border-transparent font-medium text-neutral-400 hover:text-neutral-700"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {/* 商品多排网格：一共12个，桌面4列x3排、手机2列x6排，无横向滚动 */}
      <div className="px-4 pt-4 sm:px-8 sm:pt-5 lg:px-12">
        <div key={tab.key} className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-5">
          {tab.products.slice(0, 12).map((p, i) => (
            <div key={p.id} className="min-w-0">
              <ProductCard p={p} lang={lang} variant="home" imagePriority={active === 0 && i < 2} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-center px-4 pb-1 pt-5 sm:pt-6">
        <Link href={tab.href}
          className="rounded-full bg-neutral-950 px-8 py-3 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:bg-neutral-700">
          {tab.cta}
        </Link>
      </div>
    </section>
  );
}

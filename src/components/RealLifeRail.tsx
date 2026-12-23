"use client";
import Link from "next/link";
import { useRef, useState, useEffect, useCallback } from "react";

export default function RealLifeRail({ items, zh }: { items: any[]; zh: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [canL, setCanL] = useState(false);
  const [canR, setCanR] = useState(true);
  const update = useCallback(() => {
    const el = ref.current; if (!el) return;
    setCanL(el.scrollLeft > 4);
    setCanR(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);
  useEffect(() => { update(); window.addEventListener("resize", update); return () => window.removeEventListener("resize", update); }, [update]);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * Math.max(320, ref.current.clientWidth * 0.8), behavior: "smooth" });
  const btn = "absolute top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black text-white text-xl font-black flex items-center justify-center shadow-lg border-2 border-white hover:bg-neutral-800 active:scale-95 transition disabled:opacity-30 disabled:pointer-events-none";
  return (
    <div className="relative">
      <button type="button" aria-label={zh ? "向左滚动" : "Rolar para esquerda"} onClick={() => scroll(-1)} disabled={!canL} className={`${btn} left-2 sm:left-4`}>‹</button>
      <button type="button" aria-label={zh ? "向右滚动" : "Rolar para direita"} onClick={() => scroll(1)} disabled={!canR} className={`${btn} right-2 sm:right-4`}>›</button>
      <div ref={ref} onScroll={update} className="pm-rail flex flex-nowrap gap-2 overflow-x-auto overflow-y-hidden px-4 sm:px-6 pb-2 snap-x scroll-smooth">
        {items.map((r: any) => {
          const inner = <>
            <img src={r.imageUrl} alt={r.captionPt || r.author || "PEIRUMAN"} loading="lazy"
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-300" />
            {(r.author || r.captionPt || r.captionZh) && (
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-10 text-white">
                {r.author && <span className="block text-xs font-bold">{r.author}</span>}
                {(zh ? r.captionZh : r.captionPt) && <span className="block text-[11px] text-white/80 line-clamp-1">{zh ? r.captionZh : r.captionPt}</span>}
              </span>)}
          </>;
          const cls = "shrink-0 w-40 sm:w-52 aspect-square relative overflow-hidden bg-neutral-100 group snap-start block";
          return r.product
            ? <Link key={r.id} href={`/produto/${r.product.slug}`} className={cls}>{inner}</Link>
            : <div key={r.id} className={cls}>{inner}</div>;
        })}
      </div>
    </div>);
}

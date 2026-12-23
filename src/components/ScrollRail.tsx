"use client";
// 横滚区统一外壳：左右箭头（点击滚一屏）+ 桌面可见细滚动条 + 右侧渐隐提示。
// 此前各横滚区用 [scrollbar-width:none] 隐藏滚条，桌面用户看不出能左右滚。
import { useRef, useState, useEffect, useCallback, type CSSProperties, type ReactNode } from "react";

export default function ScrollRail({ zh, className = "", style, children, alwaysArrows = false }: { zh: boolean; className?: string; style?: CSSProperties; children: ReactNode; alwaysArrows?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [canL, setCanL] = useState(false);
  const [canR, setCanR] = useState(false);
  const update = useCallback(() => {
    const el = ref.current; if (!el) return;
    setCanL(el.scrollLeft > 4);
    setCanR(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);
  useEffect(() => {
    update();
    const t = setTimeout(update, 300); // 图片加载后宽度变化再校准
    window.addEventListener("resize", update);
    return () => { clearTimeout(t); window.removeEventListener("resize", update); };
  }, [update]);
  const scroll = (dir: number) => {
    const el = ref.current; if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    // 常驻箭头模式循环：到头再点回起点、到起点再点去末尾
    if (alwaysArrows && max > 4 && dir > 0 && el.scrollLeft >= max - 4) { el.scrollTo({ left: 0, behavior: "smooth" }); return; }
    if (alwaysArrows && max > 4 && dir < 0 && el.scrollLeft <= 4) { el.scrollTo({ left: max, behavior: "smooth" }); return; }
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.85), behavior: "smooth" });
  };
  const btn = "absolute top-[38%] -translate-y-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white/95 text-xl font-bold text-neutral-950 shadow-md transition hover:bg-neutral-950 hover:text-white active:scale-95";
  return (
    <div className="relative">
      {(canL || alwaysArrows) && (
        <button type="button" aria-label={zh ? "向左滚动" : "Rolar para esquerda"} onClick={() => scroll(-1)} className={`${btn} left-1 sm:left-2 ${alwaysArrows && !canL ? "opacity-70" : ""}`}>‹</button>
      )}
      {(canR || alwaysArrows) && (
        <button type="button" aria-label={zh ? "向右滚动" : "Rolar para direita"} onClick={() => scroll(1)} className={`${btn} right-1 sm:right-2 ${alwaysArrows && !canR ? "opacity-70" : ""}`}>›</button>
      )}
      {canR && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-10 bg-gradient-to-l from-white to-transparent" />}
      <div ref={ref} onScroll={update} style={style} className={`pm-rail scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>{children}</div>
    </div>
  );
}

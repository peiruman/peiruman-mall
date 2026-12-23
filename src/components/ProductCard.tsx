"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isFav, toggleFav } from "./favorites";
import { brl, pixPrice } from "@/lib/utils";
import { usePixDiscountPercent } from "./PixDiscountProvider";
import { formatPixDiscountPercent } from "@/lib/pixDiscount";
import { fixPtSpecText } from "@/lib/specText";
import { parseImages } from "@/lib/media";
import { homeCardImage, shortProductTitle, packUnitInfo, isIllustrationImage } from "@/lib/productDisplay";
import { addToCart } from "./cart";

// Insider 风色卡圆点（规格1颜色实物图优先，其次色值）
const SWATCH: Record<string, string> = {
  preto:"#111", negro:"#111", "黑色":"#111", branco:"#fff", "白色":"#fff",
  cinza:"#a3a3a3", "cinza claro":"#d4d4d4", "cinza escuro":"#525252", "灰色":"#a3a3a3", "浅灰":"#d4d4d4", "深灰":"#525252",
  creme:"#f5eeda", bege:"#e7d8b7", "米色":"#e7d8b7", marrom:"#7c4a2d", "棕色":"#7c4a2d",
  amarelo:"#facc15", "黄色":"#facc15", rosa:"#f9a8d4", "粉色":"#f9a8d4",
  azul:"#3b82f6", "azul claro":"#93c5fd", "azul marinho":"#1e3a8a", "蓝色":"#3b82f6", "浅蓝":"#93c5fd",
  verde:"#22c55e", "verde salvia":"#a3b18a", "绿色":"#22c55e", vermelho:"#ef4444", "红色":"#ef4444",
  laranja:"#f97316", "橙色":"#f97316", roxo:"#a855f7", "紫色":"#a855f7",
};
const normC = (v: string) => v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function swatches(p: any): { hex?: string; image?: string; label: string }[] {
  try {
    const dims = JSON.parse(p.specDimsJson || "[]");
    const dim = dims.find((d: any) => /cor|color/i.test(d.namePt || "") || /颜色/.test(d.nameZh || ""))
      || dims.find((d: any) => (d.values || []).some((v: any) => v.image || SWATCH[normC(v.pt || "")]));
    if (dim?.values?.length) return dim.values.map((v: any) => ({ hex: SWATCH[normC(v.pt || "")] || SWATCH[(v.zh || "").trim()], image: v.image, label: fixPtSpecText(v.pt || v.zh) }));
    const colors = JSON.parse(p.colorsJson || "[]");
    if (Array.isArray(colors)) return colors.map((c: string) => ({ hex: SWATCH[normC(c)], label: c }));
  } catch {}
  return [];
}

export default function ProductCard({ p, lang, agentSlug, sellPrice, custom, imagePriority = false, variant }: { p: any; lang: string; agentSlug?: string; sellPrice?: number; custom?: any; imagePriority?: boolean; variant?: "home" }) {
  const variantPrices = Array.isArray(p.variants) ? p.variants.map((v: any) => v.price).filter((x: any) => x > 0) : [];
  const minVariant = variantPrices.length ? Math.min(...variantPrices) : null;
  const price = sellPrice ?? minVariant ?? p.price; // 有规格时显示最低规格价，防列表价与结算价对不上
  const href = `/produto/${p.slug}${agentSlug ? `?loja=${agentSlug}` : ""}${sellPrice ? `&preco=${sellPrice}` : ""}`;
  const zh = lang === "zh";
  const name = (zh ? custom?.customTitleZh : custom?.customTitlePt) || (zh ? p.nameZh : p.namePt);
  let customImgs: string[] = [];
  try { customImgs = JSON.parse(custom?.customImagesJson || "[]"); } catch {}
  const images = custom?.customCover || customImgs.length
    ? [...new Set([custom.customCover, ...customImgs].filter(Boolean))].slice(0, 9)
    : parseImages(p);
  const [fav, setFav] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const [added, setAdded] = useState(false);
  const pixDiscountPercent = usePixDiscountPercent();
  const dots = swatches(p);
  // 首页卡（大站式）：单品上脚图优先、短标题，文字区只留价格 + Pix 价
  const home = variant === "home";
  const displayName = home ? shortProductTitle(name, zh) : name;
  const cover = home && !custom ? homeCardImage(p) || images[0] : images[0];
  const pack = packUnitInfo(p, price); // 套装单件价（Kit N 双 · 每双价），无套装不显示
  useEffect(() => { setFav(isFav(p.slug)); }, [p.slug]);
  const illustration = imgErr || isIllustrationImage(cover || p.imageUrl);
  const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
  const buy = () => {
    if (hasVariants) { location.href = href; return; } // 有规格先选规格，避免加错
    addToCart({ productId: p.id, slug: p.slug, name, price, qty: 1, imageUrl: cover || p.imageUrl || "", agentSlug });
    setAdded(true); setTimeout(() => setAdded(false), 1800);
  };
  return (
    <div className={`group flex h-full min-w-0 flex-col ${home ? "bg-white" : ""}`}>
      <Link href={href} className="relative block aspect-square overflow-hidden bg-neutral-100" aria-label={displayName}>
        {illustration
          ? <span aria-hidden className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-neutral-900 via-neutral-700 to-neutral-500 px-4 text-center">
              <span className="text-[11px] font-black uppercase tracking-[0.35em] text-white/90">PEIRUMAN</span>
              <span className="line-clamp-2 text-xs font-semibold text-white/70">{displayName}</span>
            </span>
          : <img width={1000} height={1000} src={cover || p.imageUrl} alt={displayName} loading={imagePriority ? "eager" : "lazy"} fetchPriority={imagePriority ? "high" : "auto"} decoding="async" referrerPolicy="no-referrer" onError={() => setImgErr(true)} className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]" />}
        {!home && (
        <button aria-label="favorito" onClick={e => { e.preventDefault(); setFav(toggleFav({ slug: p.slug, name, price, imageUrl: cover || p.imageUrl })); }}
          className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-white/90 text-sm flex items-center justify-center transition ${fav ? "opacity-100" : "opacity-0 group-hover:opacity-100 max-md:opacity-70"}`}>{fav ? "♥" : "♡"}</button>)}
      </Link>
      <div className="flex flex-1 flex-col pt-2.5">
        <Link href={href}><h3 title={name} className={`${home ? "text-sm sm:text-[15px]" : "text-[13px]"} min-h-[2.5em] break-words font-medium leading-snug text-neutral-900 line-clamp-2`}>{displayName}</h3></Link>
        {!home && dots.length > 0 && (
          <div className="flex items-center gap-1 mt-1.5">
            {dots.slice(0, 6).map((d, i) => d.image && !isIllustrationImage(d.image)
              ? <img key={i} src={d.image} alt="" title={d.label} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-3 h-3 rounded-full object-cover border border-neutral-200" />
              : <span key={i} title={d.label} className="w-3 h-3 rounded-full border border-neutral-200" style={{ background: d.hex || "#e5e5e5" }} />)}
            {dots.length > 6 && <span className="text-[10px] text-neutral-400">+{dots.length - 6}</span>}
          </div>)}
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-extrabold tracking-tight text-neutral-950 sm:text-lg">{brl(price)}{minVariant && Math.max(...variantPrices) > minVariant ? <span className="text-[11px] text-neutral-400 font-normal"> {zh ? "起" : "a partir de"}</span> : null}</span>
          {p.compareAtPrice > price && <span className="text-xs text-neutral-400 line-through">{brl(p.compareAtPrice)}</span>}
        </div>
        {pack && <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">{zh ? `${pack.count}${pack.nounZh}装 · ${brl(pack.unitPrice)}/${pack.nounZh}` : `Kit ${pack.count} ${pack.nounPt === "par" ? "pares" : "peças"} · ${brl(pack.unitPrice)}/${pack.nounPt}`}</div>}
        {pixDiscountPercent > 0 && <div className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.1em] text-emerald-700">{brl(pixPrice(price, pixDiscountPercent))} {zh ? `Pix价（减${formatPixDiscountPercent(pixDiscountPercent)}%）` : `no Pix (-${formatPixDiscountPercent(pixDiscountPercent)}%)`}</div>}
        <div className="mt-2.5 flex flex-1 items-end"><button type="button" onClick={buy} aria-label={zh ? `购买 ${displayName}` : `Comprar ${displayName}`}
          className={`inline-flex min-h-[36px] w-full items-center justify-center rounded-full border px-3 text-[11px] font-black uppercase tracking-[0.16em] transition ${added ? "border-emerald-600 bg-emerald-600 text-white" : "border-neutral-950 bg-white text-neutral-950 hover:bg-neutral-950 hover:text-white"}`}>
          <span className="py-2">{added ? (zh ? "已加入购物车 ✓" : "Adicionado ✓") : hasVariants ? (zh ? "选规格购买" : "Escolher e comprar") : (zh ? "加入购物车" : "Adicionar ao carrinho")}</span>
        </button></div>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useMemo, useState } from "react";
import { isFav, toggleFav, pushRecent } from "@/components/favorites";
import { brl, pixPrice, installments, freightByCep, parseJson } from "@/lib/utils";
import { addToCart } from "@/components/cart";
import { formatPixDiscountPercent, normalizePixDiscountPercent, pixDiscountZhLabel } from "@/lib/pixDiscount";
import { useFreeShippingThreshold } from "@/components/PixDiscountProvider";
import { freeShippingLabel } from "@/lib/freeShipping";
import { fixPtSpecText } from "@/lib/specText";


// 颜色名（葡/中）→ 色块；未知颜色用渐变占位，文字标签始终显示，不靠图标猜
const COLOR_HEX: Record<string, string> = {
  preto:"#111827", negro:"#111827", "黑色":"#111827", "黑":"#111827",
  branco:"#ffffff", "白色":"#ffffff", "白":"#ffffff",
  cinza:"#9ca3af", "cinza claro":"#d1d5db", "cinza escuro":"#4b5563", "灰色":"#9ca3af", "浅灰":"#d1d5db", "深灰":"#4b5563",
  creme:"#f5eeda", "奶油色":"#f5eeda", "米白":"#f5eeda", bege:"#e7d8b7", "米色":"#e7d8b7",
  marrom:"#7c4a2d", "棕色":"#7c4a2d", "咖啡色":"#7c4a2d", caramelo:"#c68a4b", "焦糖色":"#c68a4b",
  amarelo:"#facc15", "amarelo claro":"#fef08a", "黄色":"#facc15", "浅黄":"#fef08a", "鹅黄":"#fef08a",
  rosa:"#f9a8d4", "粉色":"#f9a8d4", "粉红":"#f472b6", pessego:"#ffdab9", "桃色":"#ffdab9", "蜜桃色":"#ffdab9",
  azul:"#3b82f6", "azul claro":"#93c5fd", "azul marinho":"#1e3a8a", "蓝色":"#3b82f6", "浅蓝":"#93c5fd", "藏青":"#1e3a8a",
  verde:"#22c55e", "verde salvia":"#a3b18a", "绿色":"#22c55e", "鼠尾草绿":"#a3b18a", "军绿":"#4d5b3a",
  vermelho:"#ef4444", "红色":"#ef4444", vinho:"#7f1d1d", "酒红":"#7f1d1d",
  laranja:"#f97316", "橙色":"#f97316", roxo:"#a855f7", lilas:"#c4b5fd", "紫色":"#a855f7", "淡紫":"#c4b5fd",
  nude:"#e3bc9a", "裸色":"#e3bc9a", dourado:"#d4af37", "金色":"#d4af37", prateado:"#c0c0c0", "银色":"#c0c0c0",
  turquesa:"#2dd4bf", "湖蓝":"#2dd4bf", caqui:"#b8a67a", "卡其":"#b8a67a",
};
const normColor = (v: string) => v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const colorHex = (...names: (string | undefined)[]) => {
  for (const n of names) { if (!n) continue; const hit = COLOR_HEX[normColor(n)] || COLOR_HEX[n.trim()]; if (hit) return hit; }
  return null;
};
const isColorDim = (dim: any) => /cor|color/i.test(dim.namePt || "") || /颜色|色彩/.test(dim.nameZh || "")
  || (dim.values || []).some((v: any) => colorHex(v.pt, v.zh));
function OptionButton({ selected, disabled, onClick, hex, image, label }: any) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-pressed={selected} title={label}
      className={`inline-flex min-h-[44px] items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border-2 text-sm font-medium transition ${selected ? "border-black bg-black text-white font-bold" : "border-gray-300 hover:border-black"} ${disabled ? "opacity-40 line-through" : ""}`}>
      {image
        ? <img src={image} alt="" aria-hidden className="w-9 h-9 rounded-lg object-cover border border-gray-300 shrink-0" />
        : hex !== undefined && (
        <span aria-hidden className="w-5 h-5 rounded-full border border-gray-400/70 shrink-0 shadow-inner"
          style={{ background: hex || "linear-gradient(135deg,#f9a8d4,#93c5fd,#fde68a)" }} />
      )}
      <span>{label}</span>
      {selected && <span aria-hidden className="font-black">✓</span>}
    </button>
  );
}

export default function BuyBox({ p, lang, agentSlug, sellPrice, variantPrices = {}, socials = {}, pixDiscountPercent: pixDiscountPercentProp }: any) {
  const pixDiscountPercent = normalizePixDiscountPercent(pixDiscountPercentProp);
  const freeShippingThreshold = useFreeShippingThreshold();
  const zh = lang === "zh";
  const variants = p.variants || [];
  const dims = parseJson(p.specDimsJson || "[]");
  const hasVariants = variants.length > 0 && dims.length > 0;
  const colors = parseJson(p.colorsJson); const sizes = parseJson(p.sizesJson);
  const firstOpts = hasVariants ? parseJson(variants[0].optionsJson) : [];
  const [sel, setSel] = useState<Record<string, string>>(() =>
    Object.fromEntries(firstOpts.map((o: any) => [o.dimPt, o.valuePt])));
  const variant = useMemo(() => hasVariants
    ? variants.find((v: any) => parseJson(v.optionsJson).every((o: any) => sel[o.dimPt] === o.valuePt)) : null,
    [hasVariants, variants, sel]);
  const [color, setColor] = useState(colors[0] || "");
  const [size, setSize] = useState(sizes[0] || "");
  const [qty, setQty] = useState(1);
  const [cep, setCep] = useState(""); const [freight, setFreight] = useState<number | null>(null);
  const [added, setAdded] = useState(false);
  const [fav, setFav] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  // 选中规格值的实物图切换详情主图（无图则恢复画廊）
  useEffect(() => {
    if (!hasVariants) return;
    const img = dims.map((d: any) => d.values.find((v: any) => v.pt === sel[d.namePt])?.image).find(Boolean) || null;
    window.dispatchEvent(new CustomEvent("pm:spec-image", { detail: img }));
  }, [sel]);
  useEffect(() => {
    setFav(isFav(p.slug));
    pushRecent({ slug: p.slug, name: zh ? p.nameZh : p.namePt, price: p.price, imageUrl: p.imageUrl });
  }, [p.slug]);
  const price = variant ? (variantPrices[variant.id] ?? (sellPrice ? Math.round(variant.price * sellPrice / p.price * 100) / 100 : variant.price))
    : (sellPrice ?? p.price);
  // 分享链接带代理归因：loja=代理slug（佣金归属）+ utm_source=渠道（渠道统计）
  const shareUrl = (channel: string) => {
    const u = new URL(`/produto/${p.slug}`, location.origin);
    const loja = agentSlug || new URLSearchParams(location.search).get("loja");
    if (loja) u.searchParams.set("loja", loja);
    if (sellPrice) u.searchParams.set("preco", String(sellPrice)); // 只传播服务端校验过的代理价
    u.searchParams.set("utm_source", channel);
    u.searchParams.set("utm_medium", "share");
    return u.toString();
  };
  const shareText = (channel: string) =>
    `${fixPtSpecText(zh ? p.nameZh : p.namePt)} — ${brl(pixPrice(price, pixDiscountPercent))}${pixDiscountPercent > 0 ? ` no Pix (-${formatPixDiscountPercent(pixDiscountPercent)}%)` : " no Pix"} na PEIRUMAN 👉 ${shareUrl(channel)}`;
  const copyText = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
    }
    setCopied(key); setTimeout(() => setCopied(null), 2500);
  };
  const shareWhatsApp = () =>
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText("whatsapp"))}`, "_blank", "noopener");
  const shareFacebook = () =>
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl("facebook"))}`, "_blank", "noopener,width=600,height=540");
  // TikTok/Instagram 无网页直发接口：点击复制文案+链接，同时直达官方主页（后台系统设置可填，未填跳平台首页），到 App/主页粘贴发布
  const socialHref = (channel: "tiktok" | "instagram") =>
    channel === "tiktok" ? (socials.tiktokUrl || "https://www.tiktok.com/")
      : (socials.instagramUrl || "https://www.instagram.com/");
  const shareCopyApp = (channel: "tiktok" | "instagram") => copyText(shareText(channel), channel);
  const stock = variant ? variant.stock : p.stock;
  useEffect(() => { if (stock > 0 && qty > stock) setQty(stock); }, [stock]); // 换规格后数量钳制到库存
  const soldOut = hasVariants ? (!variant || variant.stock <= 0) : (p.stock ?? 0) <= 0;
  const inst = installments(price);
  const add = (goCheckout: boolean) => {
    if (soldOut) return;
    addToCart({ channel: new URLSearchParams(location.search).get("utm_source") || localStorage.getItem("pm_channel") || undefined,
      productId: p.id, slug: p.slug, name: zh ? p.nameZh : p.namePt, price, qty,
      color: hasVariants ? undefined : color, size: hasVariants ? undefined : size,
      imageUrl: dims.map((d: any) => d.values.find((v: any) => v.pt === sel[d.namePt])?.image).find(Boolean) || variant?.imageUrl || p.imageUrl, agentSlug, stock,
      variantId: variant?.id, variantName: variant ? (zh ? variant.nameZh : variant.namePt) : undefined, skuCode: variant?.skuCode });
    if (goCheckout) location.href = "/checkout"; else { setAdded(true); setTimeout(() => setAdded(false), 2000); }
  };
  return (
    <div className="md:sticky md:top-36">
      <div className="text-xs text-gray-400">{zh ? p.category.nameZh : p.category.namePt} · {p.salesCount}+ {zh ? "已售" : "vendidos"}{variant && <> · SKU {variant.skuCode}</>}</div>
      <h1 className="mt-2 text-2xl sm:text-[28px] font-extrabold uppercase tracking-tight leading-tight break-words">{fixPtSpecText(zh ? p.nameZh : p.namePt)}</h1>
      <div className="mt-4 border-y py-4">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-3xl font-extrabold text-black">{brl(pixPrice(price, pixDiscountPercent))} <span className="text-sm text-green-700 font-bold">{zh ? pixDiscountZhLabel(pixDiscountPercent) : (pixDiscountPercent > 0 ? `no Pix (-${formatPixDiscountPercent(pixDiscountPercent)}%)` : "no Pix")}</span></div>
        {p.compareAtPrice > price && <div className="text-sm text-gray-400 line-through">{brl(p.compareAtPrice)}</div>}
        <div className="text-sm text-gray-500 mt-1">{zh ? "或" : "ou"} {brl(price)}{inst.n > 1 && <> · {inst.n}x {brl(inst.value)} {zh ? "信用卡分期" : "no cartão"}</>} · boleto {brl(price)}</div>
      </div>
      {hasVariants ? dims.map((dim: any) => (
        <div key={dim.namePt} className="mt-5">
          <div className="text-sm font-bold mb-2">{zh ? dim.nameZh : (/^quantidade$/i.test(dim.namePt || "") ? "Pares por kit" : dim.namePt)}: {zh ? (dim.values.find((v: any) => v.pt === sel[dim.namePt])?.zh || sel[dim.namePt]) : fixPtSpecText(sel[dim.namePt])}</div>
          <div className="flex gap-2 flex-wrap">{dim.values.map((v: any) => {
            const test = { ...sel, [dim.namePt]: v.pt };
            const match = variants.find((x: any) => parseJson(x.optionsJson).every((o: any) => test[o.dimPt] === o.valuePt));
            const out = !match || match.stock <= 0;
            return <OptionButton key={v.pt} disabled={out} onClick={() => setSel(test)}
              selected={sel[dim.namePt] === v.pt}
              image={v.image} hex={isColorDim(dim) ? colorHex(v.pt, v.zh) : undefined}
              label={zh ? v.zh : fixPtSpecText(v.pt)} />;
          })}</div>
        </div>)) : <>
        {colors.length > 0 && <div className="mt-5"><div className="text-sm font-bold mb-2">{zh ? "颜色" : "Cor"}: {color}</div>
          <div className="flex gap-2 flex-wrap">{colors.map((c: string) => (
            <OptionButton key={c} onClick={() => setColor(c)} selected={color === c} hex={colorHex(c)} label={c} />))}</div></div>}
        {sizes.length > 0 && <div className="mt-4"><div className="text-sm font-bold mb-2">{zh ? "尺码" : "Tamanho"}: {size}</div>
          <div className="flex gap-2 flex-wrap">{sizes.map((s: string) => (
            <OptionButton key={s} onClick={() => setSize(s)} selected={size === s} label={s} />))}</div></div>}
      </>}
      <div className="mt-5 flex items-center gap-3">
        <span className="text-sm font-bold">{zh ? "数量" : "Quantidade"}</span>
        <button aria-label={zh ? "减少数量" : "Diminuir quantidade"} onClick={() => setQty(Math.max(1, qty - 1))} className="w-11 h-11 min-w-[44px] min-h-[44px] border rounded-full">−</button>
        <span className="w-8 text-center font-bold">{qty}</span>
        <button aria-label={zh ? "增加数量" : "Aumentar quantidade"} disabled={qty >= stock} onClick={() => setQty(Math.min(stock, qty + 1))} className="w-11 h-11 min-w-[44px] min-h-[44px] border rounded-full disabled:opacity-40">+</button>
        <span className={`text-xs ${stock <= 10 ? "text-red-600 font-bold" : "text-gray-400"}`}>
          {soldOut ? (zh ? "该规格已售罄" : "Esgotado nesta opção") : zh ? `库存 ${stock}` : `${stock} em estoque`}</span>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <button disabled={soldOut} onClick={() => add(false)} className="min-h-[44px] border-2 border-black text-black font-bold py-3.5 rounded-full uppercase text-sm tracking-wide disabled:opacity-40">{added ? (zh ? "已加入 ✓" : "Adicionado ✓") : (zh ? "加入购物车" : "Adicionar ao carrinho")}</button>
        <button disabled={soldOut} onClick={() => add(true)} className="min-h-[44px] bg-black text-white font-bold py-3.5 rounded-full uppercase text-sm tracking-wide disabled:opacity-40">{zh ? "立即购买" : "Comprar agora"}</button>
      </div>
      <div className="mt-3 flex gap-2">
        <button onClick={() => setFav(toggleFav({ slug: p.slug, name: zh ? p.nameZh : p.namePt, price, imageUrl: p.imageUrl }))}
          className={`flex-1 min-h-[44px] border rounded-full py-2.5 text-sm font-bold ${fav ? "border-red-300 text-red-500 bg-red-50" : ""}`}>{fav ? "❤️" : "🤍"} {zh ? "收藏" : "Favoritar"}</button>
        <button onClick={() => copyText(shareUrl("link"), "link")} className="flex-1 min-h-[44px] border rounded-full py-2.5 text-sm font-bold">{copied === "link" ? "✓ " + (zh ? "已复制" : "Copiado") : "🔗 " + (zh ? "复制链接" : "Copiar link")}</button>
      </div>
      <div className="mt-3">
        <div className="text-sm font-bold mb-2">{zh ? "分享到" : "Compartilhar"}</div>
        <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-2">
          <button onClick={shareWhatsApp} className="bg-[#25D366] text-white rounded-full min-h-[44px] inline-flex items-center justify-center py-2.5 text-xs sm:text-sm font-bold">💬 WhatsApp</button>
          <button onClick={shareFacebook} className="bg-[#1877F2] text-white rounded-full min-h-[44px] inline-flex items-center justify-center py-2.5 text-xs sm:text-sm font-bold">f Facebook</button>
          <a href={socialHref("tiktok")} target="_blank" rel="noopener noreferrer" onClick={() => shareCopyApp("tiktok")} className="bg-black text-white rounded-full min-h-[44px] inline-flex items-center justify-center py-2.5 text-xs sm:text-sm font-bold text-center">{copied === "tiktok" ? "✓ " + (zh ? "已复制" : "Copiado") : "♪ TikTok"}</a>
          <a href={socialHref("instagram")} target="_blank" rel="noopener noreferrer" onClick={() => shareCopyApp("instagram")} className="bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white rounded-full min-h-[44px] inline-flex items-center justify-center py-2.5 text-xs sm:text-sm font-bold text-center">{copied === "instagram" ? "✓ " + (zh ? "已复制" : "Copiado") : "◎ Instagram"}</a>
        </div>
        {(copied === "tiktok" || copied === "instagram") &&
          <p className="text-xs text-gray-500 mt-2">{zh ? `文案和链接已复制，正在打开 ${copied === "tiktok" ? "TikTok" : "Instagram"} 主页，粘贴发布即可。` : `Texto e link copiados. Abrindo o ${copied === "tiktok" ? "TikTok" : "Instagram"}: cole para publicar.`}</p>}
      </div>
      <div className="mt-6 border rounded-2xl p-4">
        <div className="text-sm font-bold">{zh ? "运费估算（CEP）" : "Calcular frete (CEP)"}</div>
        <div className="mt-2 flex gap-2">
          <input value={cep} onChange={e => setCep(e.target.value)} placeholder="01310-100" className="border rounded-full px-4 py-2 min-h-[44px] flex-1 min-w-0" />
          <button onClick={() => setFreight(freightByCep(cep, price * qty, freeShippingThreshold))} className="bg-gray-900 text-white px-5 min-h-[44px] rounded-full text-sm font-bold">{zh ? "计算" : "Calcular"}</button>
        </div>
        {freight !== null && <p className="mt-2 text-sm">{freight === 0 ? (zh ? "免邮 🎉" : "Frete grátis 🎉") : `${zh ? "运费" : "Frete"}: ${brl(freight)}`} · {freeShippingLabel(freeShippingThreshold, zh)}
          <span className="block text-gray-500 mt-1">🚚 {zh ? "预计" : "Prazo estimado"}: {(() => { const d = parseInt(cep.replace(/\D/g, "").charAt(0) || "0"); return d <= 3 ? "2–5" : d <= 6 ? "4–8" : "6–12"; })()} {zh ? "个工作日送达" : "dias úteis"}</span></p>}
      </div>
      <ul className="mt-5 text-sm text-gray-600 space-y-1">
        <li>🛡️ {zh ? "购物保障，Pix/信用卡/boleto" : "Compra protegida: Pix, cartão até 12x e boleto"}</li>
        <li>↩️ {zh ? "签收后7天内无理由退货（CDC 第49条），寄回运费商家承担" : "Devolução em até 7 dias após a entrega (CDC art. 49), frete de retorno por nossa conta"}</li>
        <li>🚚 {zh ? "巴西全境发货" : "Envio para todo o Brasil"}</li>
      </ul>
      <div aria-hidden className="sm:hidden h-20" />
      {/* 移动端吸底购买栏 */}
      <div className="sm:hidden fixed inset-x-0 z-30 bg-white border-t px-3 py-2 flex items-center gap-2 shadow-[0_-2px_12px_rgba(0,0,0,0.06)]" style={{ bottom: "var(--pm-bottom-nav-h, 3.5rem)" }}>
        <div className="min-w-0">
          <div className="font-black text-brand leading-none">{brl(pixPrice(price, pixDiscountPercent))}</div>
          <div className="text-[10px] text-green-700">{pixDiscountPercent > 0 ? `Pix -${formatPixDiscountPercent(pixDiscountPercent)}%` : "Pix"}</div>
        </div>
        <button disabled={soldOut} onClick={() => add(false)} className="flex-1 border-2 border-brand text-brand font-bold min-h-[44px] py-2.5 rounded-full text-sm disabled:opacity-40">{zh ? "加购物车" : "Carrinho"}</button>
        <button disabled={soldOut} onClick={() => add(true)} className="flex-1 bg-brand text-white font-bold min-h-[44px] py-2.5 rounded-full text-sm disabled:opacity-40">{soldOut ? (zh ? "已售罄" : "Esgotado") : (zh ? "立即购买" : "Comprar")}</button>
      </div>
    </div>
  );
}

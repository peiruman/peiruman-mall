import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getLang } from "@/lib/i18n";
import ProductCard from "@/components/ProductCard";
import { sanitizeForPublic } from "@/lib/sanitize";
import { Countdown } from "@/components/Widgets";
import { effectivePrice } from "@/lib/pricing";
import TrackClick from "@/app/loja/[slug]/TrackClick";
import { templateById } from "@/lib/templates";
import { getSettings } from "@/lib/db";
import { formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { freeShippingLabel, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
export const dynamic = "force-dynamic";

export default async function AgentStorefrontView({ slug, templateOverride, q, cat }: { slug: string; templateOverride?: string; q?: string; cat?: string }) {
  const lang = getLang(); const zh = lang === "zh";
  const agent = await db.agentProfile.findUnique({
    where: { slug },
    include: { listings: { where: { active: true }, include: { product: { include: { category: true } } }, orderBy: [{ pinned: "desc" }, { sort: "asc" }, { createdAt: "desc" }] },
      sections: { where: { visible: true }, orderBy: { sort: "asc" } },
      coupons: { where: { active: true, status: "approved" } },
      promotions: { where: { status: "approved" }, orderBy: { createdAt: "desc" } } },
  });
  if (!agent || agent.status !== "approved" || agent.identityStatus !== "approved") notFound();
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixDiscountPercent = pixDiscountPercentFromSettings(settings);
  const freeShippingThreshold = freeShippingThresholdFromSettings(settings);
  const storeCats = [...new Map(agent.listings.map(l => [l.product.category.slug, l.product.category])).values()];
  const filtered = agent.listings.filter(l =>
    (!cat || l.product.category.slug === cat) &&
    (!q || [l.product.namePt, l.product.nameZh, l.customTitlePt || "", l.customTitleZh || ""]
      .some(n => n.toLowerCase().includes(q.toLowerCase()))));
  const grid = (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-3 gap-y-8 sm:gap-x-5">
      {filtered.map(l => <ProductCard key={l.id} p={sanitizeForPublic(l.product)} lang={lang} agentSlug={agent.slug} sellPrice={effectivePrice(l)}
        custom={settings.agentMaterialReview !== "1" || l.materialStatus === "approved" ? sanitizeForPublic(l) : null} />)}
    </div>
  );
  const empty = filtered.length === 0 && <p className="py-16 text-center text-gray-400">{agent.listings.length === 0
    ? (zh ? "店铺产品上架中" : "Produtos em breve.")
    : (zh ? "没有符合的产品，清除筛选试试。" : "Nenhum produto com esse filtro.")}</p>;
  const storeFilter = agent.listings.length > 0 && (
    <div className="mb-6 space-y-3">
      <form className="relative max-w-md" action={`/loja/${agent.slug}`} method="get">
        {cat && <input type="hidden" name="cat" value={cat} />}
        <input name="q" defaultValue={q || ""} placeholder={zh ? "在本店搜索..." : "Buscar nesta loja..."}
          className="w-full border rounded-full px-4 py-2.5 pr-11 text-sm outline-none focus:border-brand" />
        <button aria-label="buscar" className="absolute right-1 top-1/2 -translate-y-1/2 bg-brand text-white w-8 h-8 rounded-full text-sm">🔍</button>
      </form>
      {storeCats.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">
        <Link href={`/loja/${agent.slug}${q ? `?q=${encodeURIComponent(q)}` : ""}`}
          className={`px-3 py-1.5 rounded-full border text-sm whitespace-nowrap ${!cat ? "border-brand bg-brand text-white font-bold" : ""}`}>{zh ? "全部" : "Todos"}</Link>
        {storeCats.map((c: any) => (
          <Link key={c.slug} href={`/loja/${agent.slug}?cat=${c.slug}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`px-3 py-1.5 rounded-full border text-sm whitespace-nowrap ${cat === c.slug ? "border-brand bg-brand text-white font-bold" : ""}`}>{c.icon || ""} {zh ? c.nameZh : c.namePt}</Link>))}
      </div>}
    </div>);
  const announcement = (zh ? agent.announcementZh : agent.announcementPt) || agent.announcementPt;
  const extras = (
    <div className="max-w-7xl mx-auto px-4 sm:px-6">
      <TrackClick slug={agent.slug} />
      {announcement && <div className="mt-4 bg-gold/20 border border-gold rounded-2xl px-4 py-3 text-sm font-bold text-center">📢 {announcement}</div>}
      {agent.promotions.filter(pr => !pr.endsAt || new Date(pr.endsAt) >= new Date()).map(pr => (
        <div key={pr.id} className="mt-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-bold text-center">
          🎁 {zh ? pr.titleZh || pr.titlePt : pr.titlePt}
          {pr.type === "full_reduction" && <> · {zh ? `满 R$ ${pr.threshold} 减 R$ ${pr.discount}` : `R$ ${pr.discount} OFF acima de R$ ${pr.threshold}`}</>}
          {pr.type === "flash" && <> · -{Math.round(pr.discount * 100)}%</>}
          {pr.type === "bundle" && pr.bundlePrice && <> · {zh ? "套装价" : "Kit"} R$ {pr.bundlePrice.toFixed(2)}</>}
        </div>))}
      {agent.coupons.length > 0 && <div className="mt-3 flex flex-wrap gap-2 justify-center">
        {agent.coupons.map(c => <span key={c.id} className="border border-dashed border-brand text-brand rounded-full px-4 py-1 text-sm font-bold">
          🎟️ {c.code} · {c.type === "percent" ? `${c.value}% OFF` : `R$ ${c.value} OFF`}</span>)}</div>}
      {agent.sections.map(sec => (
        <section key={sec.id} className="mt-8">
          {(zh ? sec.titleZh : sec.titlePt) && <h2 className="text-xl sm:text-2xl font-black mb-2">{zh ? sec.titleZh : sec.titlePt}</h2>}
          {sec.imageUrl && <img src={sec.imageUrl} alt="" className="w-full rounded-3xl object-cover max-h-80" />}
          {(zh ? sec.contentZh : sec.contentPt) && <p className="text-gray-600 mt-2 whitespace-pre-line">{zh ? sec.contentZh : sec.contentPt}</p>}
          {sec.linkUrl && <Link href={sec.linkUrl} className="inline-block mt-2 text-brand font-bold">{zh ? "查看详情 →" : "Ver mais →"}</Link>}
        </section>))}
      {agent.whatsapp && <a href={`https://wa.me/${agent.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"
        className="fixed bottom-5 right-5 z-40 bg-green-500 text-white font-bold px-5 py-3 rounded-full shadow-lg">💬 WhatsApp</a>}
    </div>
  );
  const tpl = templateById(templateOverride || agent.template);
  const trust = (
    <div className="mt-10 grid grid-cols-3 gap-3 text-center text-xs sm:text-sm">
      {[["🛡️", zh ? "PEIRUMAN 总部发货" : "Envio pela PEIRUMAN"], ["↩️", zh ? "7天无理由退换" : "Troca em 7 dias"],
        ["💳", `${pixDiscountPercent > 0 ? `Pix -${formatPixDiscountPercent(pixDiscountPercent)}%` : "Pix"} · ${zh ? "分期" : "até 12x"}`]].map(([icon, label]) => (
        <div key={label} className="rounded-2xl p-4" style={{ background: tpl.soft }}>{icon}<br />{label}</div>))}
    </div>
  );
  const heroText = (<>
    <div className="font-bold tracking-[0.3em] text-xs" style={{ color: tpl.accent }}>PEIRUMAN · {zh ? "官方代理店铺" : "LOJA PARCEIRA OFICIAL"}</div>
    <div className={`mt-4 flex items-center gap-4 ${tpl.layout === "center" || tpl.layout === "minimal" ? "justify-center" : ""}`}>
      {agent.avatarUrl && <img src={agent.avatarUrl} alt="" className="w-16 h-16 rounded-full object-cover border-2" style={{ borderColor: tpl.accent }} />}
      <h1 className={`${tpl.layout === "minimal" ? "text-3xl sm:text-4xl font-light tracking-wide" : "text-4xl sm:text-6xl font-black"}`}>{agent.storeName}</h1>
    </div>
    <p className="mt-4 opacity-80 max-w-xl mx-auto" style={tpl.layout === "poster" || tpl.layout === "banner" ? { marginLeft: 0 } : {}}>
      {pixDiscountPercent > 0
        ? (zh ? `精选 PEIRUMAN 全品类好物，总部直发，Pix付款减${formatPixDiscountPercent(pixDiscountPercent)}%，${freeShippingLabel(freeShippingThreshold, true)}。`
          : `Seleção PEIRUMAN com envio direto da central, ${formatPixDiscountPercent(pixDiscountPercent)}% OFF no Pix e ${freeShippingLabel(freeShippingThreshold, false)}.`)
        : (zh ? "精选 PEIRUMAN 全品类好物，总部直发，${freeShippingLabel(freeShippingThreshold, true)}。"
          : "Seleção PEIRUMAN com envio direto da central e ${freeShippingLabel(freeShippingThreshold, false)}.")}</p>
    {tpl.layout === "banner" && <div className="mt-3 font-bold" style={{ color: tpl.accent }}>🔥 {zh ? "限时特惠" : "OFERTAS"} · <Countdown /></div>}
    <Link href="#produtos" className="inline-block mt-6 font-bold px-7 py-3 rounded-full"
      style={{ background: tpl.accent, color: tpl.accentFg }}>{zh ? "立即选购" : "Comprar agora"}</Link>
  </>);
  return (
    <div data-template={tpl.id}>
      <section className="overflow-hidden relative" style={{ background: tpl.bg, color: tpl.fg }}>
        {tpl.layout === "poster" && <div className="absolute -right-6 top-6 text-[120px] leading-none font-black opacity-5 select-none hidden sm:block">PEIRUMAN</div>}
        <div className={`relative max-w-7xl mx-auto px-4 sm:px-6 ${tpl.layout === "minimal" ? "py-12 text-center" : tpl.layout === "center" ? "py-16 text-center" : "py-16 sm:py-24"}`}>
          {heroText}
        </div>
        <div className="h-1.5" style={{ background: tpl.accent }} />
      </section>
      <div id="produtos" className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <h2 className="text-2xl sm:text-3xl font-black mb-5" style={{ color: tpl.layout === "minimal" || tpl.layout === "center" ? tpl.fg : undefined }}>
          {zh ? "本店产品" : "Produtos da loja"}</h2>
        {extras}{storeFilter}{empty}{grid}{trust}
      </div>
    </div>
  );
}

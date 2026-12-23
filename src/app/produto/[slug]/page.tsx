import { notFound } from "next/navigation";
import ReviewForm from "@/components/ReviewForm";
import { db } from "@/lib/db";
import { getLang } from "@/lib/i18n";
import BuyBox from "./BuyBox";
import ProductCard from "@/components/ProductCard";
import { sanitizeForPublic } from "@/lib/sanitize";
import MediaGallery from "@/components/MediaGallery";
import { parseImages } from "@/lib/media";
import { getSettings } from "@/lib/db";
import Link from "next/link";
import { RecentlyViewed } from "@/components/StoreWidgets";
import { siteUrl, pageMeta, abs, clip, jsonLd } from "@/lib/seo";
import { applyPixDiscountCopy, formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { applyFreeShippingCopy, freeShippingLabel, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
import { getAttrTemplates, templateFor } from "@/lib/attributes";
import { effectivePrice } from "@/lib/pricing";
import { parseActivityConfig, applyActivityDiscount } from "@/lib/activity";
export async function generateMetadata({ params }: { params: { slug: string } }) {
  const zh = getLang() === "zh"; const site = await siteUrl();
  const p = await db.product.findUnique({ where: { slug: params.slug }, include: { category: true } }).catch(() => null);
  if (!p || !p.active) return pageMeta({ site, zh, path: `/produto/${params.slug}`,
    title: zh ? "产品不存在 | PEIRUMAN" : "Produto não encontrado | PEIRUMAN",
    description: zh ? "该产品已下架，看看 PEIRUMAN 其他好物。" : "Este produto saiu de linha. Veja outras ofertas na PEIRUMAN." });
  const name = zh ? p.nameZh : p.namePt;
  const metaSettings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixPct = pixDiscountPercentFromSettings(metaSettings);
  const freeThreshold = freeShippingThresholdFromSettings(metaSettings);
  const descRaw = (zh ? p.descZh : p.descPt) || (zh
    ? `${name}，PEIRUMAN 官方商城在售，Pix 9 折，满 R$99 免邮，7 天退换。`
    : `${name} na loja oficial PEIRUMAN: 10% OFF no Pix, frete grátis acima de R$ 99 e troca em até 7 dias.`);
  const desc = applyFreeShippingCopy(applyPixDiscountCopy(descRaw, pixPct, zh), freeThreshold, zh);
  return pageMeta({ site, zh, path: `/produto/${p.slug}`, image: p.imageUrl, type: "article",
    title: `${name} | PEIRUMAN`, description: desc,
    keywords: [name, zh ? p.category.nameZh : p.category.namePt, p.brand || "PEIRUMAN"].filter(Boolean) });
}

export const dynamic = "force-dynamic";
export default async function ProductDetail({ params, searchParams }: { params: { slug: string }; searchParams: any }) {
  const lang = getLang(); const zh = lang === "zh";
  const p = await db.product.findUnique({ where: { slug: params.slug }, include: { category: true, reviews: { where: { status: "visible" }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 20 }, variants: { where: { active: true }, orderBy: { sort: "asc" }, include: { agentPrices: true } } } });
  if (!p || !p.active) return notFound();
  const related = await db.product.findMany({ where: { active: true, categoryId: p.categoryId, id: { not: p.id } }, take: 4, include: { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } });
  // ?preco= 仅当它等于该代理（已审核+实名）真实铺货生效价时才采用，否则忽略，防改 URL 伪造低价展示
  let sellPrice: number | undefined = undefined;
  let variantPrices: Record<string, number> = {};
  let custom: any = null;
  if (searchParams.loja) {
    const agent = await db.agentProfile.findUnique({ where: { slug: searchParams.loja } });
    if (agent) {
      const listing = await db.agentProduct.findUnique({ where: { agentId_productId: { agentId: agent.id, productId: p.id } } });
      const settings = await getSettings().catch(() => ({} as Record<string, string>));
      if (listing && listing.active && (settings.agentMaterialReview !== "1" || listing.materialStatus === "approved")) custom = listing;
      if (listing && listing.active) {
        for (const v of p.variants) {
          const vp = v.agentPrices.find((x: any) => x.agentId === agent.id && x.active);
          if (vp) variantPrices[v.id] = vp.sellPrice;
        }
        const asked = searchParams.preco ? parseFloat(searchParams.preco) : NaN;
        const real = effectivePrice(listing);
        if (agent.status === "approved" && agent.identityStatus === "approved"
          && Number.isFinite(asked) && Math.abs(asked - real) <= 0.01) sellPrice = real;
      }
    }
  }
  // 分享直达主页：后台填的主页链接优先，IG 未填链接时用授权回调保存的用户名拼主页，都没有跳平台首页
  const siteSettings = await getSettings().catch(() => ({} as Record<string, string>));
  const socialUrl = (raw: string | undefined, handleBase: string, fallback: string) => {
    const v = (raw || "").trim();
    if (!v) return fallback;
    if (v.startsWith("@")) return handleBase + v.replace(/^@/, "");
    const u = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    try { const parsed = new URL(u); return /^https?:$/.test(parsed.protocol) ? parsed.toString() : fallback; }
    catch { return fallback; }
  };
  const socials = {
    tiktokUrl: socialUrl(siteSettings.tiktokUrl, "https://www.tiktok.com/@", "https://www.tiktok.com/"),
    instagramUrl: socialUrl(siteSettings.instagramUrl || (siteSettings.instagramUsername ? `@${siteSettings.instagramUsername}` : ""),
      "https://www.instagram.com/", "https://www.instagram.com/"),
  };
  // 本周特惠活动价：总部直营展示与结账一致（代理价入口不叠加）
  if (!sellPrice && !Object.keys(variantPrices).length) {
    const actCfg = parseActivityConfig(siteSettings.activityConfig);
    const ap: any = applyActivityDiscount(p as any, actCfg);
    if (ap !== p) { (p as any).price = ap.price; (p as any).compareAtPrice = ap.compareAtPrice; (p as any).variants = ap.variants; }
  }
  const ratingAvg = p.reviews.length ? p.reviews.reduce((s2, r) => s2 + r.rating, 0) / p.reviews.length : 0;
  const site = await siteUrl();
  const productLd = { "@context": "https://schema.org", "@graph": [
    { "@type": "Product", name: zh ? p.nameZh : p.namePt, sku: p.variants[0]?.skuCode || p.slug,
      description: clip((zh ? p.descZh : p.descPt) || (zh ? p.nameZh : p.namePt)),
      image: parseImages(p).map((u: string) => abs(site, u)),
      brand: { "@type": "Brand", name: p.brand || "PEIRUMAN" },
      category: zh ? p.category.nameZh : p.category.namePt,
      offers: (() => { const prices = p.variants.map((v: any) => v.price).filter((x: number) => x > 0);
        const lo = prices.length ? Math.min(...prices) : p.price, hi = prices.length ? Math.max(...prices) : p.price;
        const base = { url: `${site}/produto/${p.slug}`, priceCurrency: "BRL",
          priceValidUntil: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
          itemCondition: "https://schema.org/NewCondition",
          availability: (p.stock > 0 || p.variants.some((v: any) => v.stock > 0)) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", applicableCountry: "BR",
            returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow", merchantReturnDays: 7,
            returnMethod: "https://schema.org/ReturnByMail", returnFees: "https://schema.org/FreeReturn" } };
        return hi > lo ? { "@type": "AggregateOffer", ...base, lowPrice: lo.toFixed(2), highPrice: hi.toFixed(2), offerCount: prices.length }
          : { "@type": "Offer", ...base, price: lo.toFixed(2) }; })(),
      ...(p.reviews.length ? { aggregateRating: { "@type": "AggregateRating",
          ratingValue: ratingAvg.toFixed(1), reviewCount: p.reviews.length, bestRating: 5, worstRating: 1 },
        review: p.reviews.slice(0, 5).map((r: any) => ({ "@type": "Review",
          author: { "@type": "Person", name: r.author }, datePublished: new Date(r.createdAt).toISOString().slice(0, 10),
          reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          ...(r.comment ? { reviewBody: clip(r.comment, 500) } : {}) })) } : {}) },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: zh ? "首页" : "Início", item: site },
      { "@type": "ListItem", position: 2, name: zh ? p.category.nameZh : p.category.namePt,
        item: `${site}/produtos?categoria=${p.category.slug}` },
      { "@type": "ListItem", position: 3, name: zh ? p.nameZh : p.namePt, item: `${site}/produto/${p.slug}` } ] } ] };
  const pname = zh ? p.nameZh : p.namePt;
  const pixDiscountPercent = pixDiscountPercentFromSettings(siteSettings);
  const freeShippingThreshold = freeShippingThresholdFromSettings(siteSettings);
  const pixPctText = formatPixDiscountPercent(pixDiscountPercent);
  const qa: [string,string][] = zh ? [
    [`${pname} 怎么付款？`, pixDiscountPercent > 0
      ? `支持 Pix（减${pixPctText}%）、信用卡分期（结账页展示总价）和 boleto，通过 Mercado Pago 收款。`
      : "支持 Pix、信用卡分期（结账页展示总价）和 boleto，通过 Mercado Pago 收款。"],
    [`${pname} 可以退货吗？`, "签收后 7 天内无理由退货（巴西消费者法 CDC 第 49 条），在订单查询页申请。"],
    [`${pname} 发货到哪里？`, `巴西全境发货，${freeShippingLabel(freeShippingThreshold, true)}，结账页按 CEP 计算运费和时效。`],
  ] : [
    [`Como pago por ${pname}?`, pixDiscountPercent > 0
      ? `Pix com ${pixPctText}% de desconto, cartão de crédito parcelado com total exibido no checkout ou boleto, via Mercado Pago.`
      : "Pix, cartão de crédito parcelado com total exibido no checkout ou boleto, via Mercado Pago."],
    [`Posso devolver ${pname}?`, "Sim: devolução em até 7 dias após o recebimento, sem precisar justificar (CDC, art. 49), solicitando na página do pedido."],
    [`Para onde a PEIRUMAN envia ${pname}?`, `Para todo o Brasil. ${freeShippingLabel(freeShippingThreshold, false)}; valor e prazo calculados pelo CEP no checkout.`],
  ];
  (productLd["@graph"] as any[]).push({ "@type": "FAQPage", mainEntity: qa.map(([q,a]) => ({
    "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  const attrs: Record<string, any> = (() => { try { return JSON.parse(p.attributesJson || "{}"); } catch { return {}; } })();
  const INTERNAL_ATTR = /^(source|shopee.*|.*placeholder.*|.*import.*|.*internal.*|_.*)$/i;
  const isPublicAttr = (k: string, v: any) => !INTERNAL_ATTR.test(k.replace(/[\s_-]/g, ""))
    && v && (Array.isArray(v) ? v.length : String(v).trim());
  // 参数表按类目模板标签/顺序渲染（中葡标签、选项值翻译），品牌与 p.brand 去重，内部字段不外露
  const parentCat = p.category.parentId
    ? await db.category.findUnique({ where: { id: p.category.parentId }, select: { slug: true } }).catch(() => null) : null;
  const attrTpl = templateFor(await getAttrTemplates().catch(() => ({})), p.category.slug, parentCat?.slug);
  const attrValText = (f: any, v: any) => (Array.isArray(v) ? v : [v]).map((x: any) => {
    const opt = f?.options?.find((o: any) => o.pt === x);
    return zh && opt ? opt.zh : String(x);
  }).join(", ");
  const tplKeys = new Set(attrTpl.fields.map(f => f.key));
  const attrRows: [string, string][] = [
    ...attrTpl.fields
      .filter(f => isPublicAttr(f.key, attrs[f.key]) && !(f.key === "brand" && p.brand))
      .map(f => [zh ? f.labelZh : f.labelPt, attrValText(f, attrs[f.key])] as [string, string]),
    ...Object.entries(attrs)
      .filter(([k, v]) => !tplKeys.has(k) && isPublicAttr(k, v) && !(k === "brand" && p.brand))
      .map(([k, v]) => [k.replace(/([A-Z])/g, " $1"), attrValText(null, v)] as [string, string]),
  ];
  const detailBlocks: any[] = (() => { try { return JSON.parse(p.detailBlocksJson || "[]"); } catch { return []; } })();
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 sm:pb-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(productLd)} />
      <nav className="text-xs text-gray-400 mb-4 break-words leading-relaxed">
        <Link href="/" className="hover:text-brand">{zh ? "首页" : "Início"}</Link> ›{" "}
        <Link href="/produtos" className="hover:text-brand">{zh ? "产品" : "Produtos"}</Link> ›{" "}
        <Link href={`/produtos?categoria=${p.category.slug}`} className="hover:text-brand">{zh ? p.category.nameZh : p.category.namePt}</Link> ›{" "}
        <span className="text-gray-600 break-words">{zh ? p.nameZh : p.namePt}</span>
      </nav>
      <div className="flex flex-col md:flex-row gap-6 md:gap-8 lg:gap-14">
        <div className="contents md:flex md:flex-col md:flex-[1.1] min-w-0">
          <div className="order-1 md:order-none w-full min-w-0">
            <MediaGallery alt={zh ? p.nameZh : p.namePt} videoUrl={custom?.customVideoUrl || p.videoUrl}
              images={custom?.customCover || (custom?.customImagesJson && custom.customImagesJson !== "[]")
                ? [...new Set([custom.customCover, ...JSON.parse(custom.customImagesJson || "[]")].filter(Boolean))].slice(0, 9)
                : parseImages(p)} />
          </div>
          <div className="order-3 md:order-none w-full min-w-0">
      {p.reviews.length > 0 && <div className="mt-2 md:mt-6 flex items-center gap-2 text-sm">
        <span className="text-gold text-lg">{"★".repeat(Math.round(ratingAvg))}{"☆".repeat(5 - Math.round(ratingAvg))}</span>
        <b>{ratingAvg.toFixed(1)}</b><span className="text-gray-400">({p.reviews.length} {zh ? "条评价" : "avaliações"})</span>
      </div>}
      <section className="mt-2 md:mt-8">
        <h2 className="text-2xl font-black mb-3">{zh ? "产品详情" : "Descrição"}</h2>
        <p className="text-gray-600 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed max-w-3xl">{applyPixDiscountCopy((() => { const d = (zh ? custom?.customDescZh : custom?.customDescPt) || (zh ? p.descZh : p.descPt) || ""; return /占位|Shopee\s*导入|pricePlaceholder/i.test(d) ? (p.descPt || "") : d; })(), pixDiscountPercent, zh)}</p>
        {detailBlocks.length > 0 && <div className="mt-6 space-y-4 max-w-3xl">
          {detailBlocks.map((b: any, i: number) => b.type === "image" && b.url
            ? <img key={i} src={b.url} alt="" className="w-full rounded-2xl" />
            : <p key={i} className="text-gray-600 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{zh ? b.zh || b.pt : b.pt || b.zh}</p>)}
        </div>}
        {(attrRows.length > 0 || p.brand) && <div className="mt-8 max-w-3xl">
          <h3 className="text-lg font-black mb-3">{zh ? "产品属性" : "Especificações"}</h3>
          <table className="w-full text-sm border rounded-2xl overflow-hidden">
            <tbody>
              {p.brand && <tr className="border-b"><td className="bg-cream font-semibold px-4 py-2.5 w-40">{zh ? "品牌" : "Marca"}</td><td className="px-4 py-2.5">{p.brand}</td></tr>}
              {attrRows.map(([k, v]) => (
                <tr key={k} className="border-b last:border-0">
                  <td className="bg-cream font-semibold px-4 py-2.5 w-40">{k}</td>
                  <td className="px-4 py-2.5 break-words [overflow-wrap:anywhere]">{v}</td>
                </tr>))}
            </tbody>
          </table>
        </div>}
      </section>
      <section className="mt-10 max-w-3xl divide-y border-y">
        {[
          [zh ? "退换货" : "Trocas e devoluções", zh ? "签收后7天内无理由退货（CDC第49条），寄回运费商家承担；质量问题90天内处理。" : "Devolução em até 7 dias após a entrega (CDC art. 49), frete de retorno por nossa conta. Defeito: até 90 dias."],
          [zh ? "配送" : "Entrega e frete", zh ? `巴西全境发货，${freeShippingLabel(freeShippingThreshold, true)}，结账页按CEP计算运费和时效。` : `Envio para todo o Brasil. ${freeShippingLabel(freeShippingThreshold, false)}; prazo e valor calculados pelo CEP.`],
          [zh ? "付款" : "Formas de pagamento", pixDiscountPercent > 0
            ? (zh ? `Pix减${pixPctText}%、信用卡分期、boleto。` : `Pix com ${pixPctText}% OFF, cartão parcelado e boleto.`)
            : (zh ? "Pix、信用卡分期、boleto。" : "Pix, cartão parcelado e boleto.")],
        ].map(([t, b]) => (
          <details key={t} className="group py-4">
            <summary className="flex justify-between cursor-pointer font-bold text-sm uppercase tracking-wide list-none">{t}<span className="group-open:rotate-45 transition">+</span></summary>
            <p className="text-sm text-gray-600 mt-2">{b}</p>
          </details>))}
      </section>
      <section className="mt-10 max-w-3xl">
        <h2 className="text-2xl font-black mb-4">{zh ? "常见问题" : "Perguntas frequentes"}</h2>
        <div className="space-y-3">
          {qa.map(([q, a]) => <details key={q} open className="border rounded-2xl bg-white p-4">
            <summary className="font-bold cursor-pointer">{q}</summary><p className="mt-2 text-gray-600 text-sm">{a}</p></details>)}
        </div>
      </section>
      <section className="mt-10">
        <h2 className="text-2xl font-black mb-4">{zh ? "顾客评价" : "Avaliações"}</h2>
        {p.reviews.length === 0 ? <p className="text-gray-400 text-sm">{zh ? "暂无评价" : "Ainda sem avaliações."}</p> :
          <div className="space-y-3">{p.reviews.map(r => (
            <div key={r.id} className="border rounded-2xl p-4">
              <div className="text-gold">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} <span className="text-gray-700 font-semibold text-sm ml-2">{r.author}</span></div>
              <p className="text-sm text-gray-600 mt-1">{r.comment}</p>{r.reply && <p className="text-sm bg-emerald-50 rounded-xl p-3 mt-2"><b>{zh ? "商家回复：" : "Resposta da loja: "}</b>{r.reply}</p>}
            </div>))}</div>}
      <ReviewForm productId={p.id} zh={zh} /></section>
          </div>
        </div>
        <div className="order-2 md:order-none w-full min-w-0 md:flex-[0.9]">
          <BuyBox p={{ ...sanitizeForPublic(p), attributesJson: undefined }} lang={lang} agentSlug={searchParams.loja} sellPrice={sellPrice} variantPrices={variantPrices} socials={socials} pixDiscountPercent={pixDiscountPercent} />
        </div>
      </div>
      <RecentlyViewed lang={lang} excludeSlug={p.slug} />
      {related.length > 0 && <section className="mt-12">
        <h2 className="text-2xl font-black mb-5">{zh ? "相关推荐" : "Você também pode gostar"}</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-3 gap-y-8 sm:gap-x-5">{related.map((r, i) => <ProductCard key={r.id} p={sanitizeForPublic(r)} lang={lang} imagePriority={i < 2} />)}</div>
      </section>}
    </div>
  );
}

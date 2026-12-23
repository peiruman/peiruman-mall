import Link from "next/link";
import { db, getSettings } from "@/lib/db";
import { applyPixDiscountCopy, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { applyFreeShippingCopy, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
import { getLang } from "@/lib/i18n";
import ProductCard from "@/components/ProductCard";
import { sanitizeForPublic } from "@/lib/sanitize";
import { siteUrl, pageMeta } from "@/lib/seo";
import { redirect } from "next/navigation";
export async function generateMetadata({ searchParams }: { searchParams: any }) {
  const zh = getLang() === "zh"; const site = await siteUrl();
  const cat = searchParams.categoria
    ? await db.category.findUnique({ where: { slug: searchParams.categoria } }).catch(() => null) : null;
  const name = cat ? (zh ? cat.nameZh : cat.namePt)
    : searchParams.oferta === "1" ? (zh ? "特惠专区" : "Ofertas")
    : searchParams.ordem === "vendidos" ? (zh ? "爆款热卖" : "Mais vendidos")
    : searchParams.q ? `${zh ? "搜索" : "Busca"}: ${searchParams.q}`
    : (zh ? "全部产品" : "Todos os produtos");
  const qs = cat ? `?categoria=${cat.slug}` : searchParams.oferta === "1" ? "?oferta=1" : "";
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixPct = pixDiscountPercentFromSettings(settings);
  const freeThreshold = freeShippingThresholdFromSettings(settings);
  return pageMeta({ site, zh, path: `/produtos${qs}`, image: cat?.imageUrl, noindex: !!(searchParams.q || Number(searchParams.pagina) > 1),
    title: `${name} | PEIRUMAN`,
    description: applyFreeShippingCopy(applyPixDiscountCopy(zh ? `PEIRUMAN ${name}：精选好物在线选购，Pix 付款 9 折，满 R$99 免邮，7 天退换，巴西全境发货。`
      : `${name} na PEIRUMAN: compre online com 10% OFF no Pix, frete grátis acima de R$ 99, troca em 7 dias e envio para todo o Brasil.`, pixPct, zh), freeThreshold, zh),
    keywords: [name, "PEIRUMAN", zh ? "巴西网购" : "comprar online"] });
}

export const dynamic = "force-dynamic";
const PAGE_SIZE = 24;
export default async function Products({ searchParams }: { searchParams: any }) {
  const lang = getLang(); const zh = lang === "zh";
  const { q, ordem, preco, video, oferta } = searchParams;
  let { categoria } = searchParams;
  if (categoria === "moda-feminina") { // 旧服饰分类链接兼容：301 到新一级分类
    const sp = new URLSearchParams(); for (const [k, v] of Object.entries(searchParams)) if (v) sp.set(k, k === "categoria" ? "vestuario-calcados" : String(v));
    redirect(`/produtos?${sp.toString()}`);
  }
  const page = Math.max(1, parseInt(searchParams.pagina || "1") || 1);
  const categories = await db.category.findMany({ where: { active: true }, orderBy: { sort: "asc" } });
  // 子类目入口带产品数（Insider collections 式类目页）
  const catCounts = await db.product.groupBy({ by: ["categoryId"], where: { active: true }, _count: { _all: true } });
  const countOf = (id: string) => catCounts.find(c => c.categoryId === id)?._count._all || 0;
  const where: any = { active: true };
  if (categoria) { const sel = categories.find(c => c.slug === categoria) || (categoria === "vestuario-calcados" ? categories.find(c => c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽")) : undefined);
    const ids = sel ? [sel.id, ...categories.filter(c => c.parentId === sel.id).map(c => c.id)] : [];
    where.categoryId = { in: ids.length ? ids : ["__none__"] }; }
  // 搜索去重音+分词（calca 能找到 calça），在内存过滤候选集
  const norm = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (preco === "ate50") where.price = { lte: 50 };
  else if (preco === "50a100") where.price = { gt: 50, lte: 100 };
  else if (preco === "100a200") where.price = { gt: 100, lte: 200 };
  else if (preco === "acima200") where.price = { gt: 200 };
  if (video === "1") where.videoUrl = { not: null };
  if (oferta === "1") where.compareAtPrice = { not: null }; // 再内存过滤 compareAtPrice>price
  const orderBy: any = ordem === "menor" ? { price: "asc" } : ordem === "maior" ? { price: "desc" }
    : ordem === "vendidos" ? { salesCount: "desc" } : { createdAt: "desc" };
  let total: number, products: any[];
  if (q || oferta === "1") {
    const all = await db.product.findMany({ where, orderBy, take: 1000, include: { category: true, variants: { where: { active: true }, select: { price: true, optionsJson: true } } } });
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const matched = all.filter(p => oferta !== "1" || (p.compareAtPrice && p.compareAtPrice > p.price)).filter(p => { if (!q) return true; const hay = norm([p.namePt, p.nameZh, p.descPt, p.descZh, p.brand, p.category?.namePt, p.category?.nameZh].join(" ")); return tokens.every(tok => hay.includes(tok)); });
    total = matched.length;
    const safePage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    products = matched.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  } else {
    total = await db.product.count({ where });
    const safePage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    products = await db.product.findMany({ where, orderBy, skip: (safePage - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } });
  }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // 评价聚合（卡片星级）
  const ratings = products.length ? await db.review.groupBy({
    by: ["productId"], where: { productId: { in: products.map(p => p.id) }, status: "visible" },
    _avg: { rating: true }, _count: { rating: true },
  }) : [];
  const ratingMap = Object.fromEntries(ratings.map(r => [r.productId, { avg: r._avg.rating || 0, count: r._count.rating }]));
  const cat = categories.find(c => c.slug === categoria) || (categoria === "vestuario-calcados" ? categories.find(c => c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽")) : undefined);
  const title = oferta === "1" ? (zh ? "优惠专区" : "Ofertas") : ordem === "vendidos" ? (zh ? "热卖" : "Mais vendidos") : ordem === "novidades" ? (zh ? "新品" : "Novidades") : q ? `${zh ? "搜索" : "Busca"}: “${q}”` : cat ? (zh ? cat.nameZh : cat.namePt) : (zh ? "全部产品" : "Produtos");
  const qs = (patch: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const cur: Record<string, any> = { categoria, q, ordem, preco, video, oferta, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) sp.set(k, v);
    const s = sp.toString();
    return `/produtos${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full border text-sm whitespace-nowrap ${active ? "border-brand bg-brand text-white font-bold" : "text-gray-600 hover:border-brand"}`;
  const recommended = total === 0
    ? await db.product.findMany({ where: { active: true }, orderBy: { salesCount: "desc" }, take: 4, include: { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } }) : [];
  const parentCat = cat?.parentId ? categories.find(c => c.id === cat.parentId) : null;
  const bannerCat = parentCat || cat;
  return (
    <>
    {cat && (
      <section className="relative w-full overflow-hidden bg-neutral-950 text-white">
        {bannerCat?.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bannerCat.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />
        )}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <nav className="text-xs text-white/70 mb-4">
            <Link href="/" className="hover:text-white">{zh ? "首页" : "Início"}</Link> ›{" "}
            {parentCat && <><Link href={`/produtos?categoria=${parentCat.slug}`} className="hover:text-white">{zh ? parentCat.nameZh : parentCat.namePt}</Link> › </>}
            <span className="text-white">{zh ? cat.nameZh : cat.namePt}</span>
          </nav>
          <h1 className="text-4xl sm:text-5xl font-black uppercase tracking-tight">{title}</h1>
          <p className="mt-3 max-w-xl text-sm sm:text-base text-white/80">
            {zh ? `在 PEIRUMAN 选${cat.nameZh}，巴西本土发货，7 天内可退换。` : `Explore ${cat.namePt.toLowerCase()} na PEIRUMAN, com envio do Brasil e troca em até 7 dias.`}
          </p>
          <p className="mt-2 text-sm text-white/60">{total} {zh ? "件产品" : total === 1 ? "produto" : "produtos"}</p>
        </div>
      </section>
    )}
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {!cat && <>
      <nav className="text-xs text-gray-400 mb-2">
        <Link href="/" className="hover:text-brand">{zh ? "首页" : "Início"}</Link> ›{" "}
        <span className="text-gray-600">{zh ? "产品" : "Produtos"}</span>
      </nav>
      <div className="flex items-end gap-3 flex-wrap">
        <h1 className="text-3xl font-black">{title}</h1>
        <span className="text-sm text-gray-400 pb-1">{total} {zh ? "件产品" : total === 1 ? "produto" : "produtos"}</span>
      </div>
      </>}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
        <Link href={qs({ categoria: undefined, pagina: undefined })} className={`px-4 py-2 rounded-full text-sm whitespace-nowrap ${!categoria ? "bg-brand text-white" : "bg-gray-100"}`}>{zh ? "全部" : "Todos"}</Link>
        {categories.filter(c => !c.parentId).map(c => (
          <Link key={c.id} href={qs({ categoria: c.slug, pagina: undefined })} className={`px-4 py-2 rounded-full text-sm whitespace-nowrap ${categoria === c.slug || cat?.parentId === c.id ? "bg-brand text-white" : "bg-gray-100"}`}>{c.icon || ""} {zh ? c.nameZh : c.namePt}</Link>))}
      </div>
      {cat && (() => { const parentId = cat.parentId || cat.id; const kids = categories.filter(c => c.parentId === parentId); return kids.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          <Link href={qs({ categoria: categories.find(c => c.id === parentId)?.slug, pagina: undefined })} className={chip(categoria === categories.find(c => c.id === parentId)?.slug)}>{zh ? "全部" : "Todos"}</Link>
          {kids.map(c => (
            <Link key={c.id} href={qs({ categoria: c.slug, pagina: undefined })} className={chip(categoria === c.slug)}>{zh ? c.nameZh : c.namePt} <span className="opacity-60">({countOf(c.id)})</span></Link>))}
        </div>); })()}
      <div className="mt-2 flex gap-2 overflow-x-auto pb-2 items-center">
        <span className="text-xs font-bold text-gray-400 whitespace-nowrap">{zh ? "排序" : "Ordenar"}:</span>
        {[["recentes", zh ? "最新" : "Recentes"], ["vendidos", zh ? "销量" : "Mais vendidos"], ["menor", zh ? "价格低→高" : "Menor preço"], ["maior", zh ? "价格高→低" : "Maior preço"]].map(([v, label]) => (
          <Link key={v} href={qs({ ordem: v })} className={chip(ordem === v || (!ordem && v === "recentes"))}>{label}</Link>))}
      </div>
      <div className="mt-1 flex gap-2 overflow-x-auto pb-2 items-center">
        <span className="text-xs font-bold text-gray-400 whitespace-nowrap">{zh ? "价格" : "Preço"}:</span>
        {[[undefined, zh ? "全部" : "Todos"], ["ate50", "Até R$ 50"], ["50a100", "R$ 50–100"], ["100a200", "R$ 100–200"], ["acima200", zh ? "R$ 200以上" : "Acima de R$ 200"]].map(([v, label]: any) => (
          <Link key={label} href={qs({ preco: v })} className={chip(preco === v)}>{label}</Link>))}
        <Link href={qs({ video: video === "1" ? undefined : "1" })} className={chip(video === "1")}>▶ {zh ? "有视频" : "Com vídeo"}</Link>
        {(categoria || q || preco || video || oferta) && <Link href="/produtos" className="text-sm text-red-500 font-bold whitespace-nowrap px-2">✕ {zh ? "清除筛选" : "Limpar filtros"}</Link>}
      </div>
      {products.length === 0 ? (
        <div className="py-14 text-center">
          <div className="text-6xl">🔍</div>
          <p className="mt-4 text-gray-500">{zh ? "没有找到符合的产品，换个关键词或清除筛选试试。" : "Nenhum produto encontrado. Tente outra busca ou limpe os filtros."}</p>
          <Link href="/produtos" className="inline-block mt-4 bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "查看全部产品" : "Ver todos os produtos"}</Link>
          {recommended.length > 0 && <div className="mt-12 text-left">
            <h2 className="text-xl font-black mb-4">{zh ? "热销推荐" : "Mais vendidos"}</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-3 gap-y-8 sm:gap-x-5">{recommended.map(p => <ProductCard key={p.id} p={sanitizeForPublic(p)} lang={lang} />)}</div>
          </div>}
        </div>
      ) : <>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-x-3 gap-y-8 sm:gap-x-5">
          {products.map(p => <ProductCard key={p.id} p={sanitizeForPublic({ ...p, ratingAvg: ratingMap[p.id]?.avg || 0, ratingCount: ratingMap[p.id]?.count || 0 })} lang={lang} />)}
        </div>
        {pages > 1 && <nav className="mt-10 flex justify-center gap-2 flex-wrap">
          {page > 1 && <Link href={qs({ pagina: String(page - 1) })} className={chip(false)}>‹ {zh ? "上一页" : "Anterior"}</Link>}
          {Array.from({ length: pages }, (_, i) => i + 1)
            .filter(n => n === 1 || n === pages || Math.abs(n - page) <= 2)
            .map(n => <Link key={n} href={qs({ pagina: String(n) })} className={chip(n === page)}>{n}</Link>)}
          {page < pages && <Link href={qs({ pagina: String(page + 1) })} className={chip(false)}>{zh ? "下一页" : "Próxima"} ›</Link>}
        </nav>}
      </>}
    </div>
    </>
  );
}

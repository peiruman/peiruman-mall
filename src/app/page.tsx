import Link from "next/link";
import { db } from "@/lib/db";
import { getLang, t } from "@/lib/i18n";
import ProductCard from "@/components/ProductCard";
import RealLifeRail from "@/components/RealLifeRail";
import ScrollRail from "@/components/ScrollRail";
import HomeProductTabs from "@/components/HomeProductTabs";
import { parseActivityConfig, applyActivityDiscount, activityInWindow } from "@/lib/activity";
import CoverImg from "@/components/CoverImg";
import { sanitizeForPublic } from "@/lib/sanitize";
import { getSettings } from "@/lib/db";
import { brl } from "@/lib/utils";
import { siteUrl, pageMeta, jsonLd } from "@/lib/seo";
import { orgLd } from "@/lib/geo";
import { applyPixDiscountCopy, formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { applyFreeShippingCopy, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
import { Fragment } from "react";
import { parseHomeSectionOrder, parseHomePosterHidden, parseHomeModuleConfig } from "@/lib/homeSections";
import { homeCardImage, shortProductTitle, isIllustrationImage, hasRealCardImage } from "@/lib/productDisplay";
export async function generateMetadata() {
  const zh = getLang() === "zh";
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixPct = pixDiscountPercentFromSettings(settings);
  const freeThreshold = freeShippingThresholdFromSettings(settings);
  return pageMeta({ site: await siteUrl(), zh, path: "/",
    title: zh ? "PEIRUMAN 官方商城 — 新品、爆款、特惠" : "PEIRUMAN — Novidades, mais vendidos e ofertas",
    description: applyFreeShippingCopy(applyPixDiscountCopy(zh ? "PEIRUMAN 新品上市与爆款特惠：时尚女装、袜子、美妆、家居、3C，Pix 9 折，满 R$99 免邮，巴西全境发货。"
      : "Novidades e mais vendidos na PEIRUMAN: moda, beleza, casa e tecnologia. 10% OFF no Pix, frete grátis acima de R$ 99, envio para todo o Brasil.", pixPct, zh), freeThreshold, zh),
    keywords: ["PEIRUMAN", "novidades", "mais vendidos", "ofertas", "loja online Brasil"] });
}

export const dynamic = "force-dynamic";

export default async function Home() {
  const lang = getLang();
  const zh = lang === "zh";
  const settings = await getSettings();
  const pixPct = pixDiscountPercentFromSettings(settings);
  const freeThreshold = freeShippingThresholdFromSettings(settings);
  const [sections, categories, realLife] = await Promise.all([
    db.homepageSection.findMany({ where: { visible: true }, orderBy: { sort: "asc" } }),
    db.category.findMany({ where: { active: true }, orderBy: { sort: "asc" } }),
    db.realLifePhoto.findMany({ where: { status: "approved" },
      include: { product: { select: { slug: true, namePt: true, nameZh: true, active: true } } },
      orderBy: [{ sort: "asc" }, { createdAt: "desc" }], take: 24 }),
  ]);
  // 首页固定产品分区：袜子（鞋袜分类+袜子名，排除凉鞋/内裤）/ 内裤（lingerie 分类，拆分前按内裤名兜底）
  // / 热卖（销量降序）/ 新品（创建时间降序）。多取候选供跨分区去重后仍凑满 8 件。
  const catIdsOf = (...slugs: string[]) => {
    const ids = slugs.flatMap(slug => {
      const sel = categories.find((c: any) => c.slug === slug) || (slug === "vestuario-calcados" ? categories.find((c: any) => c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽")) : undefined);
      return sel ? [sel.id, ...categories.filter((c: any) => c.parentId === sel.id).map((c: any) => c.id)] : [];
    });
    return ids.length ? [...new Set(ids)] : ["__none__"];
  };
  const variantInclude = { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } as const;
  const bySales = [{ salesCount: "desc" }, { createdAt: "desc" }, { id: "desc" }] as any;
  const [socksProducts, underwearProducts, hotProducts, newProducts] = await Promise.all([
    db.product.findMany({ where: { active: true, categoryId: { in: catIdsOf("calcados-meias", "meias-femininas", "meias-masculinas") },
        OR: [{ namePt: { contains: "Meia" } }, { namePt: { contains: "meia" } },
             { namePt: { contains: "Soquete" } }, { namePt: { contains: "soquete" } },
             { nameZh: { contains: "袜" } }] },
      take: 32, orderBy: bySales, include: variantInclude }),
    db.product.findMany({ where: { active: true,
        OR: [{ categoryId: { in: catIdsOf("lingerie") } },
             { namePt: { contains: "Calcinha" } }, { namePt: { contains: "calcinha" } },
             { namePt: { contains: "Cueca" } }, { namePt: { contains: "cueca" } },
             { namePt: { contains: "Roupa Íntima" } }, { namePt: { contains: "roupa íntima" } },
             { namePt: { contains: "Fio Dental" } }, { nameZh: { contains: "内裤" } }, { nameZh: { contains: "内衣" } }] },
      take: 32, orderBy: bySales, include: variantInclude }),
    db.product.findMany({ where: { active: true }, take: 32, orderBy: bySales, include: variantInclude }),
    db.product.findMany({ where: { active: true }, take: 32,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }] as any, include: variantInclude }),
  ]);
  // 类目产品栏目：按栏目 categorySlug 拉该类目产品（后台新增类目后首页直接调用）
  const catProducts: Record<string, any[]> = {};
  for (const s of sections.filter((x: any) => x.type === "category" && x.categorySlug)) {
    const sel = categories.find((c: any) => c.slug === s.categorySlug);
    const ids = sel ? [sel.id, ...categories.filter((c: any) => c.parentId === sel.id).map((c: any) => c.id)] : [];
    catProducts[s.id] = await db.product.findMany({ where: { active: true, categoryId: { in: ids.length ? ids : ["__none__"] } },
      take: s.layout === "grid2" ? 4 : 8, orderBy: { salesCount: "desc" }, include: { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } });
  }
  // 有效封面：非空且不是占位图；无有效封面的视频不展示，避免大面积空白
  const validCover = (u?: string | null) => {
    const s = (u || "").trim();
    return s && !isIllustrationImage(s) ? s : undefined; // SVG 卡通占位图不做封面
  };
  const realOnly = (list: any[]) => list.filter((x: any) => hasRealCardImage(x));
  const rawVideoProducts = sections.some((x: any) => x.type === "video") ? []
    : await db.product.findMany({ where: { active: true, videoUrl: { not: null } }, take: 10, orderBy: { salesCount: "desc" }, include: { variants: { where: { active: true }, select: { price: true, optionsJson: true } } } });
  const videoProducts = rawVideoProducts.flatMap((vp: any) => {
    const videoUrl = (vp.videoUrl || "").trim();
    const poster = validCover(homeCardImage(vp)) || validCover(vp.imageUrl);
    return videoUrl && poster ? [{ ...vp, videoUrl, poster }] : [];
  });
  const grid = (list: any[], priority = false) => (
    <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 sm:gap-y-6 sm:gap-x-5 sm:px-8 lg:grid-cols-5 lg:px-12">
      {list.map((p, i) => <ProductCard key={p.id} p={sanitizeForPublic(p)} lang={lang} variant="home" imagePriority={priority && i < 2} />)}
    </div>
  );
  const sectionHead = (title: string, href?: string) => (
    <div className="flex items-end justify-between gap-6 px-4 pb-3 pt-6 sm:px-8 sm:pb-4 sm:pt-10 lg:px-12">
      <h2 className="min-w-0 break-words text-xl font-extrabold uppercase leading-none tracking-[-0.02em] text-neutral-950 sm:text-2xl">{title}</h2>
      {href && <Link href={href} className="shrink-0 whitespace-nowrap border-b border-neutral-950 pb-1 text-[11px] font-bold uppercase tracking-[0.18em] hover:text-neutral-500">{zh ? "查看全部" : "Ver tudo"}</Link>}
    </div>
  );
  const shown = new Set<string>();
  const site = await siteUrl();
  const homeLd = { "@context": "https://schema.org", "@graph": [
    orgLd(site, settings, zh),
    { "@type": "WebSite", name: "PEIRUMAN", url: site, inLanguage: zh ? "zh-CN" : "pt-BR",
      potentialAction: { "@type": "SearchAction", target: `${site}/produtos?q={search_term_string}`, "query-input": "required name=search_term_string" } } ] };
  const fresh = (list: any[], n = 4) => { const out = list.filter(x => !shown.has(x.id)).slice(0, n); out.forEach(x => shown.add(x.id)); return out; };
  const renderHero = (s: any, priority = false) => {
    const title = zh ? s.titleZh : s.titlePt;
    return (
        <section key={s.id}>
          {/* Insider 风全屏海报：大图铺满 + 黑色渐变 + 左下大字全大写 + 白色胶囊按钮；文案/图片后台可改 */}
          <div className="relative bg-black text-white overflow-hidden min-h-[46svh] sm:min-h-[50vh] lg:min-h-[54vh] flex items-end">
            <img src={s.imageUrl || settings.heroImageUrl || "/images/hero-poster.jpg"} alt="PEIRUMAN" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-center" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-transparent to-transparent" />
            <div className="relative w-full min-w-0 px-4 sm:px-8 lg:px-12 pt-6 sm:pt-12 pb-5 sm:pb-8">
              <div className="pm-eyebrow flex items-center gap-4 text-white/80"><span aria-hidden className="h-px w-10 bg-white/70" />
                {zh ? (s.themeEyebrowZh || settings.heroEyebrowZh || "官方商店 / 巴西") : (s.themeEyebrowPt || settings.heroEyebrowPt || "LOJA OFICIAL / BRASIL")}
              </div>
              <h1 className="mt-4 font-extrabold uppercase text-[clamp(1.9rem,6vw,3.5rem)] leading-[0.95] tracking-[-0.02em] max-w-3xl break-words [overflow-wrap:anywhere]">
                {zh ? (s.themeTitleZh || (title && title !== "巴西本土品牌，全品类好物" ? title : settings.heroTitleZh || "让每一天，都过得更好。"))
                  : (s.themeTitlePt || (title && title !== "Estilo e qualidade para todo o Brasil" ? title : settings.heroTitlePt || "O melhor do seu dia."))}
              </h1>
              <p className="mt-3 line-clamp-2 text-white/85 text-sm sm:text-base font-light leading-relaxed max-w-lg">
                {zh ? (s.themeSubZh || settings.heroSubZh || "家居、科技与配饰，陪伴你的每一种节奏。") : (s.themeSubPt || settings.heroSubPt || "Casa, tecnologia e acessórios para o seu ritmo.")}
              </p>
              <div className="mt-5 flex items-center gap-5 flex-wrap">
                <Link href={s.linkUrl || "/produtos"} className="bg-white text-black text-xs font-bold uppercase tracking-[0.18em] px-8 py-3.5 rounded-full hover:bg-neutral-200 transition">
                  {zh ? (s.themeBtnZh || settings.heroBtnZh || "探索系列") : (s.themeBtnPt || settings.heroBtnPt || "Explorar coleção")}</Link>
                <Link href="/produtos?oferta=1" className="border-b border-white/70 pb-1 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:border-white hover:text-neutral-200">
                  {zh ? "查看特惠" : "Ver ofertas"}</Link>
              </div>
            </div>
          </div>
        </section>);
  };
  const renderSection = (s: any) => {
    const title = zh ? s.titleZh : s.titlePt;
    switch (s.type) {
      case "hero": return renderHero(s);
      case "categories": return (
        <section key={s.id} className="bg-white">
          {sectionHead(title || t(lang, "categories"))}
          <div className="grid grid-cols-2 gap-3 px-4 sm:gap-4 sm:px-8 md:grid-cols-3 lg:px-12 xl:grid-cols-6">
            {categories.filter((c: any) => !c.parentId).map(c => (
              <Link key={c.id} href={`/produtos?categoria=${c.slug}`} className="group block bg-white">
                <div className="relative aspect-square overflow-hidden bg-gradient-to-br from-neutral-900 via-neutral-700 to-neutral-500">
                  <CoverImg src={validCover(c.imageUrl)} className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]" />
                </div>
                <div className="py-3 text-xs font-bold uppercase tracking-[0.14em] leading-snug break-words line-clamp-2">{zh ? c.nameZh : c.namePt}</div>
              </Link>))}
          </div>
        </section>);
      case "category": {
        if (["calcados-meias", "meias-femininas", "meias-masculinas", "lingerie"].includes(s.categorySlug || "")) return null; // 已由固定袜子/内裤分区展示
        const cat = categories.find((c: any) => c.slug === s.categorySlug);
        const list = fresh(catProducts[s.id] || [], s.layout === "grid2" ? 4 : 8); if (!list.length) return null;
        return (
        <section key={s.id} className="bg-white">
          {sectionHead(title || (cat ? (zh ? cat.nameZh : cat.namePt) : ""), s.categorySlug ? `/produtos?categoria=${s.categorySlug}` : undefined)}
          {grid(list)}
        </section>); }
      case "featured": return null; // 已由固定「热卖」分区（销量降序）展示
      case "new": return null; // 已由固定「新品」分区（创建时间降序）展示
      case "video": {
        const cover = validCover(s.imageUrl);
        if (!cover) return null; // 无有效封面隐藏整区，有封面才显示，不留标题+空白
        const videoUrl = (s.videoUrl || "").trim();
        return (
        <section key={s.id} className="bg-white">
          {sectionHead(title || (zh ? "视频种草" : "Vídeos em destaque"))}
          <Link href={s.linkUrl || "/produtos"} className="relative block aspect-[4/5] overflow-hidden bg-black sm:aspect-video sm:max-h-[760px]">
            {videoUrl
              ? <video src={videoUrl} poster={cover} muted loop playsInline autoPlay className="w-full h-full object-cover opacity-90" />
              : <img src={cover} alt="" className="w-full h-full object-cover opacity-80" />}
          </Link>
        </section>); }
      case "banner": return (
        <section key={s.id} className="bg-white pt-6 sm:pt-10">
          <Link href={s.linkUrl || "/produtos"} className="relative block min-h-[44svh] overflow-hidden bg-black text-white sm:min-h-[50vh]">
            <CoverImg src={validCover(s.imageUrl)} className="absolute inset-0 w-full h-full object-cover opacity-30" />
            <div className="relative flex min-h-[44svh] flex-col items-start justify-end p-4 pb-8 sm:min-h-[50vh] sm:p-8 sm:pb-10 lg:p-12">
              <h2 className="max-w-3xl text-[clamp(1.75rem,5vw,3.5rem)] font-extrabold uppercase leading-[0.95] tracking-[-0.02em]">{title}</h2>
              <span className="inline-block mt-6 bg-white text-black text-[11px] font-bold uppercase tracking-[0.2em] px-7 py-3.5 rounded-full">{zh ? "查看详情" : "Ver ofertas"}</span>
            </div>
          </Link>
        </section>);
      case "agent": return null; // 代理招募已移到代理中心 /revenda，首页不再展示
      default: return null;
    }
  };
  // Insider 式选项卡：新品/热卖/袜子/内裤（顺序后台「首页装修」可调），横滑商品卡
  const tabDefs: Record<string, { labelZh: string; labelPt: string; ctaZh: string; ctaPt: string; href: string; list: any[] }> = {
    new: { labelZh: "新品", labelPt: "Novidades", ctaZh: "查看新品", ctaPt: "Ver novidades", href: "/produtos?ordem=novidades", list: newProducts },
    hot: { labelZh: "热卖", labelPt: "Mais vendidos", ctaZh: "查看热卖", ctaPt: "Ver mais vendidos", href: "/produtos?ordem=vendidos", list: hotProducts },
    underwear: { labelZh: "内裤", labelPt: "Calcinhas", ctaZh: "查看内裤", ctaPt: "Ver calcinhas", href: "/produtos?categoria=lingerie", list: underwearProducts },
    socks: { labelZh: "袜子", labelPt: "Meias", ctaZh: "查看袜子", ctaPt: "Ver meias", href: "/produtos?q=Meia", list: socksProducts },
  };
  const tabSeen = new Set<string>(); // 选项卡之间也去重：同一双袜子不在新品/热卖/袜子反复出现
  const homeTabs = parseHomeSectionOrder(settings.homeSectionOrder).map(key => {
    const d = tabDefs[key];
    const products = realOnly(d.list).filter((p: any) => !tabSeen.has(p.id)).slice(0, 12); // 每 tab 12 件多排网格
    products.forEach((p: any) => tabSeen.add(p.id));
    products.forEach((p: any) => shown.add(p.id));
    return { key, label: zh ? d.labelZh : d.labelPt, cta: zh ? d.ctaZh : d.ctaPt, href: d.href,
      products: products.map((p: any) => sanitizeForPublic(p)) };
  });
  // 品类入口（海报正下方）：一级大类多品类入口，只展示有在售商品的品类，
  // 封面优先类目图，其次该品类（含子类目）热卖品的单品图；无图用黑底大字母，不编造品类。
  const parentCats = categories.filter((c: any) => !c.parentId);
  const categoryEntrance = (await Promise.all(parentCats.map(async (c: any) => {
    const ids = [c.id, ...categories.filter((x: any) => x.parentId === c.id).map((x: any) => x.id)];
    const [count, candidates] = await Promise.all([
      db.product.count({ where: { active: true, categoryId: { in: ids } } }),
      db.product.findMany({ where: { active: true, categoryId: { in: ids } }, orderBy: bySales, take: 8 }),
    ]);
    // 封面优先级：后台类目封面图 > 该类真实商品单品图 > 品牌渐变+文字，不用卡通占位
    const realFirst = candidates.find((x: any) => hasRealCardImage(x));
    return { slug: (c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽")) ? "vestuario-calcados" : c.slug, label: zh ? c.nameZh : c.namePt, count,
      img: validCover(c.imageUrl) || (realFirst ? validCover(homeCardImage(realFirst)) : undefined) };
  }))).filter(c => c.count > 0); // 不限数量：多时左右滑动，封面优先后台类目图
  const heroSections = sections.filter((s: any) => s.type === "hero");
  // 首页顺序：综合海报（品牌 Hero + 品类入口 + 新品/热卖选项卡）
  // → 服饰海报 → 电子海报 → 户外海报，每张品类海报下带该品类商品。
  // 海报图取品类封面或该品类热卖品单品图；品类无在售商品时整段不展示，不留空白海报。
  const firstImg = (list: any[]) => { for (const p of list) { const img = validCover(homeCardImage(p)); if (img) return img; } return undefined; };
  // 专题文案/图后台可编辑（SiteSetting topic* 键，admin/homepage 编辑区），留空用默认文案/类目封面
  const topicOv = (prefix: string, d: any) => ({
    ...d,
    img: validCover(settings[prefix + "ImageUrl"]) || d.img,
    eyebrowPt: settings[prefix + "EyebrowPt"] || d.eyebrowPt, eyebrowZh: settings[prefix + "EyebrowZh"] || d.eyebrowZh,
    titlePt: settings[prefix + "TitlePt"] || d.titlePt, titleZh: settings[prefix + "TitleZh"] || d.titleZh,
    subPt: settings[prefix + "SubPt"] || d.subPt, subZh: settings[prefix + "SubZh"] || d.subZh,
    btnPt: settings[prefix + "BtnPt"] || d.btnPt, btnZh: settings[prefix + "BtnZh"] || d.btnZh,
  });
  // 服饰/科技/户外专题横幅已移除（与上方按品类逛重复），专题区只保留本周特惠。
  // 活动海报区：标题/图片/链接优先后台 banner 栏目，特惠商品取划线价>售价的真实特惠品，
  // 没有特惠品时用热卖品 + Pix 折扣文案（折扣读后台设置），不编造折扣。
  const bannerSec = sections.find((s: any) => s.type === "banner");
  const offerCandidates = await db.product.findMany({ where: { active: true, compareAtPrice: { not: null } },
    take: 32, orderBy: bySales, include: variantInclude });
  const offerList = offerCandidates.filter((p: any) => p.compareAtPrice > p.price);
  const activityCfg = parseActivityConfig(settings.activityConfig);
  const activityChosen = activityCfg.productIds.length
    ? (await db.product.findMany({ where: { active: true, id: { in: activityCfg.productIds } }, include: variantInclude }))
        .sort((a: any, b: any) => activityCfg.productIds.indexOf(a.id) - activityCfg.productIds.indexOf(b.id))
    : [];
  const activityProducts = activityChosen.length ? activityChosen.slice(0, activityCfg.count) : (() => {
    // 未自主配置：优先真实特惠品，与上方 tabs 去重；不足时用热卖品补齐（仍去重）
    const out: any[] = []; const seen = new Set<string>(shown);
    for (const list of [realOnly(offerList), realOnly(hotProducts)]) {
      for (const x of list) { if (out.length >= activityCfg.count) break; if (!seen.has(x.id)) { seen.add(x.id); out.push(x); } }
      if (out.length >= activityCfg.count) break;
    }
    return out;
  })();
  const activityImg = validCover(activityCfg.bgImageUrl) || validCover(settings.topicActivityImageUrl) || validCover(bannerSec?.imageUrl) || firstImg(activityProducts);
  const otherSections = sections.filter((s: any) => !["hero", "categories", "featured", "new", "agent", "banner"].includes(s.type)
    && !(s.type === "category" && ["vestuario-calcados", "moda-feminina", "tecnologia", "outdoor"].includes(s.categorySlug || "")));
  // 本周特惠：单独保留活动海报+推荐商品；隐藏沿用后台 homePosterHidden 的 activity 开关。
  const activityTopic = topicOv("topicActivity", {
    key: "activity", slug: "activity", img: activityImg, href: bannerSec?.linkUrl || "/produtos?oferta=1",
    eyebrowPt: "OFERTAS", eyebrowZh: "活动专区",
    titlePt: bannerSec?.titlePt && !bannerSec.titlePt.includes("%") ? bannerSec.titlePt : "Ofertas da semana.",
    titleZh: bannerSec?.titleZh && !bannerSec.titleZh.includes("%") ? bannerSec.titleZh : "本周特惠。",
    subPt: `Escolhas inteligentes, preços especiais${pixPct > 0 ? ` e ${formatPixDiscountPercent(pixPct)}% OFF no Pix` : ""}.`,
    subZh: `精选好物，特别价格${pixPct > 0 ? `，Pix 付款再减 ${formatPixDiscountPercent(pixPct)}%` : ""}。`,
    btnPt: "Ver ofertas", btnZh: "看特惠", products: [] as any[],
  });
  const posterHidden = parseHomePosterHidden(settings.homePosterHidden);
  const showActivity = !posterHidden.has("activity") && activityInWindow(activityCfg); // 未开始/到期自动隐藏
  const renderTopicCard = (d: any) => (
    <article key={d.key} className="min-w-0" aria-label={zh ? d.titleZh : d.titlePt}>
      <Link href={d.href} className="group relative flex h-[180px] items-end overflow-hidden bg-neutral-950 bg-gradient-to-br from-neutral-950 via-neutral-800 to-neutral-600 text-white sm:h-[220px] md:h-[260px]" style={{ backgroundColor: "#111111" }} data-topic-poster={d.key}>
        <CoverImg src={validCover(d.img)} className="absolute inset-0 h-full w-full object-cover object-center transition duration-700 ease-out group-hover:scale-[1.04]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        <div className="relative w-full min-w-0 p-3 pb-3.5 sm:p-5">
          <p className="pm-eyebrow text-white/80">{zh ? d.eyebrowZh : d.eyebrowPt}</p>
          <h3 className="mt-1.5 max-w-md break-words text-base font-extrabold uppercase leading-[0.98] tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-2xl md:text-3xl">{zh ? d.titleZh : d.titlePt}</h3>
          <p className="mt-1 line-clamp-1 max-w-md text-[11px] font-light leading-relaxed text-white/85 sm:line-clamp-2 sm:text-sm">{zh ? d.subZh : d.subPt}</p>
          <span className="mt-2.5 inline-block rounded-full bg-white px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-black transition group-hover:bg-neutral-200 sm:px-5 sm:py-2 sm:text-[11px]">{zh ? d.btnZh : d.btnPt}</span>
        </div>
      </Link>
    </article>
  );
  const trustItems = [
    { icon: <path d="M12 2l7 7-7 7-7-7zM12 22l-7-7 7-7 7 7z" />, k: pixPct > 0 ? `-${formatPixDiscountPercent(pixPct)}% no Pix` : "Pix", v: zh ? "Pix 付款立减" : "desconto à vista" },
    { icon: <path d="M3 7h11v10H3zM14 10h4l3 3v4h-7zM7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />, k: freeThreshold > 0 ? brl(freeThreshold) : (zh ? "全境发货" : "Todo o Brasil"), v: zh ? "满额免邮" : "frete grátis" },
    { icon: <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2M20 4v4h-4M4 20v-4h4" />, k: zh ? "7 天" : "7 dias", v: zh ? "签收后退换" : "troca/devolução" },
    { icon: <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6zM9 12l2 2 4-4" />, k: zh ? "安全支付" : "Compra segura", v: zh ? "Pix / 卡 / Boleto" : "Pix, cartão e boleto" },
  ];
  const moduleCfg = parseHomeModuleConfig(settings.homeModuleConfig, settings.homePosterOrder, settings.homePosterHidden);
  const moduleHidden = new Set(moduleCfg.hidden);
  const safeLink = (v: string | undefined, fallback: string) => { const u = String(v || "").trim(); return (u.startsWith("/") && !u.startsWith("//")) || /^https:\/\//i.test(u) ? u : fallback; };
  // 品牌+代理紧凑并排：桌面各50%高260px，手机上下两卡各150px+间距12=312px；各自可经 homeModuleConfig 隐藏
  const duoCard = (o: any) => (
    <article className={`relative overflow-hidden bg-gradient-to-br from-neutral-950 via-neutral-800 to-neutral-600 text-white h-[150px] md:h-[260px] ${o.span ? "md:col-span-2" : ""}`} aria-label={o.label}>
      <CoverImg src={validCover(o.img)} className="absolute inset-0 h-full w-full object-cover object-center" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/10" />
      <div className="relative flex h-full flex-col justify-center px-5 py-4 sm:px-7 md:px-9">
        <p className="pm-eyebrow text-white/65">{o.eyebrow}</p>
        <h2 className="mt-1.5 max-w-md break-words text-xl font-extrabold uppercase leading-[1.02] tracking-[-0.01em] sm:text-2xl md:mt-2 md:text-[32px]">{o.title}</h2>
        <p className="mt-1.5 line-clamp-2 max-w-md text-xs font-light leading-relaxed text-white/85 md:mt-2 md:text-sm">{o.sub}</p>
        {o.tags ? <div className="mt-2 hidden flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/85 min-[420px]:flex md:mt-3">{o.tags.map((x: string) => <span key={x} className="border border-white/25 px-2 py-1">{x}</span>)}</div> : null}
        <div className="mt-3 md:mt-4"><Link href={o.href} className="inline-block rounded-full bg-white px-6 py-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-black transition hover:bg-neutral-200">{o.btn}</Link></div>
      </div>
    </article>);
  const duoCards = [
    !moduleHidden.has("brand") ? { key: "brand", label: zh ? "品牌故事" : "Sobre a PEIRUMAN", img: settings.brandImageUrl,
      eyebrow: zh ? (settings.brandEyebrowZh || "PEIRUMAN · 巴西") : (settings.brandEyebrowPt || "PEIRUMAN · BRASIL"),
      title: zh ? (settings.brandTitleZh || "巴西本地发货，圣保罗直达你家。") : (settings.brandTitlePt || "Enviado do Brasil, de São Paulo para você."),
      sub: zh ? (settings.brandSubZh || "圣保罗发货，配送巴西全境，签收后 7 天可退换。") : (settings.brandSubPt || "Envio de São Paulo para todo o Brasil, com troca em até 7 dias após a entrega."),
      btn: zh ? (settings.brandBtnZh || "了解 PEIRUMAN") : (settings.brandBtnPt || "Conheça a PEIRUMAN"), href: safeLink(settings.brandLinkUrl, "/sobre") } : null,
    !moduleHidden.has("agent") ? { key: "agent", label: zh ? "代理合作" : "Seja um parceiro", img: settings.agentImageUrl,
      eyebrow: zh ? (settings.agentEyebrowZh || "PEIRUMAN · 代理合作") : (settings.agentEyebrowPt || "PEIRUMAN · PARCEIROS"),
      title: zh ? (settings.agentTitleZh || "你来卖，我们发货。") : (settings.agentTitlePt || "Você vende, a gente entrega."),
      sub: zh ? (settings.agentSubZh || "一键铺货、总部发货，佣金 Pix 提现，无需囤货。") : (settings.agentSubPt || "Liste em um clique, a gente envia e você recebe comissão via Pix. Sem estoque."),
      tags: zh ? ["一键铺货", "专属商城", "推广链接", "佣金 Pix"] : ["1 clique", "Loja exclusiva", "Seu link", "Comissão Pix"],
      btn: zh ? (settings.agentBtnZh || "成为代理") : (settings.agentBtnPt || "Seja um parceiro"), href: safeLink(settings.agentLinkUrl, "/parceiros") } : null,
  ].filter(Boolean) as any[];
  const duoBlock = duoCards.length ? (
    <section className="bg-white px-4 pt-6 sm:px-8 md:pt-10 lg:px-12" aria-label={zh ? "品牌与代理合作" : "Marca e parceiros"}>
      <div className="grid gap-3 md:grid-cols-2 md:gap-4">
        {duoCards.map(c => <Fragment key={c.key}>{duoCard({ ...c, span: duoCards.length === 1 })}</Fragment>)}
      </div>
    </section>) : null;
  const duoFirstKey = moduleCfg.order.find(k => k === "brand" || k === "agent");
  const homeBlocks: Record<string, any> = {
    hero: renderHero(heroSections[0] || { id: "default-hero" }, true),
    categories: categoryEntrance.length > 0 ? (
      <section className="bg-white px-4 pt-6 sm:px-8 sm:pt-8 lg:px-12" aria-label={zh ? "按品类逛" : "Compre por categoria"}>
        <div className="flex items-end justify-between gap-6 pb-3">
          <h2 className="text-xl font-extrabold uppercase leading-none tracking-[-0.02em] text-neutral-950 sm:text-2xl">{zh ? "按品类逛" : "Compre por categoria"}</h2>
          <Link href="/produtos" className="shrink-0 whitespace-nowrap border-b border-neutral-950 pb-1 text-[11px] font-bold uppercase tracking-[0.18em] hover:text-neutral-500">{zh ? "全部商品" : "Ver tudo"}</Link>
        </div>
        {/* 左右滑动条：桌面一排约3.5个（第四个露边提示可滑）、平板2.8、手机2.2，
            箭头常驻（到头循环）；类目≤3时按实际数量均分不留空白 */}
        <ScrollRail zh={zh} alwaysArrows style={{ ["--cols" as any]: Math.min(categoryEntrance.length, 3.5), ["--tcols" as any]: Math.min(categoryEntrance.length, 2.8), ["--mcols" as any]: Math.min(categoryEntrance.length, 2.2) }} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {categoryEntrance.map(c => (
            <Link key={c.slug} href={`/produtos?categoria=${c.slug}`} className="group block w-[calc((100%-12px)/var(--mcols))] shrink-0 snap-start sm:w-[calc((100%-24px)/var(--tcols))] lg:w-[calc((100%-36px)/var(--cols))]">
              <span className="relative block h-[180px] overflow-hidden bg-gradient-to-br from-neutral-900 via-neutral-700 to-neutral-500 sm:h-[220px] lg:h-[260px]">
                <CoverImg src={c.img} alt={c.label} className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.05]" />
                <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 text-[12px] font-extrabold uppercase leading-snug tracking-[0.1em] text-white sm:text-[13px]">
                  <span className="line-clamp-2 break-words">{c.label}</span><span aria-hidden className="text-base font-light leading-none">→</span>
                </span>
              </span>
            </Link>))}
        </ScrollRail>
      </section>) : null,
    trust: (
      <section className="bg-white px-4 pt-4 sm:px-8 sm:pt-6 lg:px-12" aria-label={zh ? "购物保障" : "Vantagens"}>
        <div className="grid grid-cols-2 gap-x-3 gap-y-3 border-y border-neutral-200 py-3 sm:grid-cols-4 sm:py-3.5">
          {trustItems.map(x => (
            <div key={x.v} className="flex min-w-0 items-center gap-3 px-1">
              <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" className="shrink-0 text-neutral-950">{x.icon}</svg>
              <span className="min-w-0">
                <span className="block break-words text-sm font-extrabold leading-snug tracking-tight text-neutral-950">{x.k}</span>
                <span className="block break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.12em] text-neutral-500">{x.v}</span>
              </span>
            </div>))}
        </div>
      </section>),
    tabs: <HomeProductTabs tabs={homeTabs} lang={lang} />,
    topics: showActivity ? (
      <section className="bg-white px-4 pt-6 sm:px-8 sm:pt-10 lg:px-12" aria-label={zh ? "本周特惠" : "Ofertas da semana"}>
        {renderTopicCard(activityTopic)}
        {activityProducts.length > 0 && (
          <div className="pt-5">
            {/* 本周特惠推荐多排网格：一共最多12个，桌面4列x3排、手机2列，无横向滚动 */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-5">
              {activityProducts.slice(0, 12).map((p: any) => (
                <div key={p.id} className="min-w-0">
                  <ProductCard p={sanitizeForPublic(applyActivityDiscount(p, activityCfg))} lang={lang} variant="home" />
                </div>))}
            </div>
          </div>)}
      </section>) : null,
    brand: duoFirstKey === "brand" ? duoBlock : null,
    agent: duoFirstKey === "agent" ? duoBlock : null,
    extra: otherSections.length > 0 ? <>{otherSections.map(renderSection)}</> : null,
    reallife: realLife.some((r: any) => !isIllustrationImage(r.imageUrl)) ? (
      <section className="bg-white pb-2">
        {sectionHead(zh ? "真人实拍" : "PEIRUMAN in real life")}
        <RealLifeRail zh={zh} items={JSON.parse(JSON.stringify(realLife.filter((r: any) => (!r.product || r.product.active) && !isIllustrationImage(r.imageUrl))))} />
      </section>) : null,
    video: videoProducts.length > 0 ? (
      <section className="bg-white pb-5 sm:pb-10">
        {sectionHead(zh ? "刷视频逛好物" : "Vídeos em destaque")}
        <div className="px-4 sm:px-8 lg:px-12"><ScrollRail zh={zh} alwaysArrows className="flex snap-x gap-3 overflow-x-auto pb-2 sm:gap-5">
          {videoProducts.map((vp: any) => (
            <Link key={vp.id} href={`/produto/${vp.slug}`} className="block w-[44vw] max-w-[220px] shrink-0 snap-start bg-white sm:w-[30vw] sm:max-w-[260px] lg:w-[min(var(--vw),260px)]"
              style={{ ["--vw" as any]: `calc((100% - ${(Math.min(videoProducts.length,5)-1)*20}px) / ${Math.min(videoProducts.length,5)})` }}>
              <span className="relative block aspect-[9/16] overflow-hidden bg-neutral-950">
                <video src={vp.videoUrl} poster={vp.poster} muted loop playsInline autoPlay className="absolute inset-0 h-full w-full object-cover" />
                <span aria-hidden className="absolute inset-0 flex items-center justify-center"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-lg text-white">▶</span></span>
              </span>
              <span className="block pt-3 text-sm font-medium leading-snug line-clamp-2">{shortProductTitle(zh ? vp.nameZh : vp.namePt, zh)}</span>
              <span className="block pb-1 pt-1 text-base font-extrabold">{brl(vp.price)}</span>
            </Link>))}
        </ScrollRail></div>
      </section>) : null,
  };
  return (
    <div className="bg-white text-neutral-950">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(homeLd)} />
      {moduleCfg.order
        .filter(key => !moduleHidden.has(key) && homeBlocks[key])
        .map(key => <Fragment key={key}>{homeBlocks[key]}</Fragment>)}
    </div>);
}

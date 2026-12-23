import Link from "next/link";
import { db, getSettings } from "@/lib/db";
import { getLang } from "@/lib/i18n";
import { getCurrentUser } from "@/lib/auth";
import { ruleSettings } from "@/lib/rules";
import { siteUrl, pageMeta, jsonLd } from "@/lib/seo";
import { brl } from "@/lib/utils";
import {
  parseParceirosConfig, parceirosVideoEmbed,
  type ParceirosConfig, type ParceirosModule,
} from "@/lib/parceiros";
import {
  ParceirosTracker, ParceirosRegisterLink, CommissionCalculator, type ParceirosLevel,
} from "@/components/ParceirosClient";

export const dynamic = "force-dynamic";

// 代理营销落地页 /parceiros：独立招募页（不影响零售与代理系统），
// 内容后台「代理落地页」配置（SiteSetting parceirosConfig），葡语为主、跟随 pm_lang 中葡切换。

const FALLBACK_LEVELS: ParceirosLevel[] = [
  { level: "bronze", namePt: "Bronze", nameZh: "青铜代理", rate: 0.10 },
  { level: "silver", namePt: "Prata", nameZh: "白银代理", rate: 0.18 },
  { level: "gold", namePt: "Ouro", nameZh: "黄金代理", rate: 0.25 },
];

async function loadConfig(): Promise<{ cfg: ParceirosConfig; settings: Record<string, string> }> {
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  return { cfg: parseParceirosConfig(settings.parceirosConfig), settings };
}

export async function generateMetadata() {
  const zh = getLang() === "zh";
  const { cfg } = await loadConfig();
  return pageMeta({
    site: await siteUrl(), zh, path: "/parceiros", image: cfg.heroImageUrl || null,
    title: zh
      ? "成为 PEIRUMAN 代理 — 零囤货卖货，总部代发"
      : "Seja um Parceiro PEIRUMAN — Venda sem estoque, a gente entrega",
    description: zh ? cfg.heroSubZh : cfg.heroSubPt,
    keywords: ["revenda", "parceiro PEIRUMAN", "dropshipping Brasil", "venda sem estoque", "renda extra"],
  });
}

const sectionCls = "mx-auto w-full max-w-6xl px-4 sm:px-6 py-10 sm:py-14";
const eyebrowCls = "text-[11px] font-black uppercase tracking-[0.28em] text-neutral-400";
const h2Cls = "mt-2 text-2xl sm:text-4xl font-black uppercase tracking-tight";
const primaryBtnCls = "inline-flex min-h-[48px] items-center justify-center bg-black text-white text-sm font-black uppercase tracking-[0.08em] px-7 py-3.5 rounded-full hover:bg-neutral-800 transition";
const ghostBtnCls = "inline-flex min-h-[48px] items-center justify-center border border-black text-black text-sm font-black uppercase tracking-[0.08em] px-7 py-3.5 rounded-full hover:bg-black hover:text-white transition";

export default async function ParceirosPage() {
  const zh = getLang() === "zh";
  const { cfg, settings } = await loadConfig();
  const [user, categories, demo, levelRows, rules] = await Promise.all([
    getCurrentUser().catch(() => null),
    db.category.findMany({ where: { active: true }, orderBy: { sort: "asc" } }).catch(() => []),
    // 演示店铺运行时查：slug=demo 且已审核才链 /loja/demo，否则链 /revenda 说明注册后开通
    db.agentProfile.findUnique({ where: { slug: "demo" }, select: { slug: true, status: true, storeName: true } }).catch(() => null),
    db.agentLevelConfig.findMany({ orderBy: { commissionRate: "asc" } }).catch(() => []),
    ruleSettings().catch(() => null),
  ]);
  const isAgent = user?.role === "agent";
  const levels: ParceirosLevel[] = levelRows.length
    ? levelRows.map(l => ({ level: l.level, namePt: l.namePt, nameZh: l.nameZh, rate: l.commissionRate }))
    : FALLBACK_LEVELS;
  const waitDays = rules?.commissionWaitDays ?? 7;
  const withdrawMin = rules?.withdrawMin ?? 10;
  const topCategories = categories.filter(c => !c.parentId);
  const shownCategories = (topCategories.length ? topCategories : categories).slice(0, 12);
  const demoHref = demo?.status === "approved" ? "/loja/demo" : "/revenda";
  const whatsapp = (settings.whatsapp || "").replace(/\D/g, "");
  const waText = encodeURIComponent(zh
    ? "你好，我想了解 PEIRUMAN 代理合作。"
    : "Olá! Quero saber mais sobre ser parceiro PEIRUMAN.");
  const t = (pt: string, zhText: string) => (zh ? zhText : pt);

  const steps: [string, string][] = [
    [t("Cadastre-se e seja aprovado", "注册并通过审核"),
     t("Cadastro gratuito com CPF ou CNPJ e verificação de identidade.", "免费注册，CPF 或 CNPJ 均可，通过实名审核。")],
    [t("Escolha os produtos", "选品铺货"),
     t("Publique produtos do catálogo PEIRUMAN na sua loja com um clique.", "从 PEIRUMAN 商品库一键选品上架到你的店铺。")],
    [t("Compartilhe e venda", "分享推广"),
     t("Divulgue seu link no WhatsApp, Instagram, TikTok e onde quiser.", "把店铺链接分享到 WhatsApp、Instagram、TikTok 等渠道。")],
    [t("Receba sua comissão", "佣金提现"),
     t(`Comissão disponível ${waitDays} dias após a entrega, saque via Pix.`, `签收 ${waitDays} 天后佣金可提现，Pix 到账。`)],
  ];

  const sections: Record<ParceirosModule, React.ReactNode> = {
    hero: (
      <section key="hero" className="relative overflow-hidden bg-black text-white">
        {cfg.heroImageUrl
          ? <img src={cfg.heroImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
          : <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-neutral-800 via-black to-neutral-900" />}
        <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6 py-14 sm:py-24">
          <p className="text-[11px] font-black uppercase tracking-[0.32em] text-white/60">
            {t(cfg.heroEyebrowPt, cfg.heroEyebrowZh)}
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl sm:text-6xl font-black uppercase leading-[1.02] tracking-tight">
            {t(cfg.heroTitlePt, cfg.heroTitleZh)}
          </h1>
          <p className="mt-5 max-w-2xl text-base sm:text-lg leading-relaxed text-white/75">
            {t(cfg.heroSubPt, cfg.heroSubZh)}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {isAgent
              ? <Link href="/agent" className="inline-flex min-h-[52px] items-center justify-center bg-white text-black text-sm font-black uppercase tracking-[0.08em] px-8 py-4 rounded-full hover:bg-neutral-200 transition">
                  {t("Abrir meu painel", "进入代理后台")}
                </Link>
              : <ParceirosRegisterLink label={t(cfg.heroBtnPt, cfg.heroBtnZh)}
                  className="inline-flex min-h-[52px] items-center justify-center bg-white text-black text-sm font-black uppercase tracking-[0.08em] px-8 py-4 rounded-full hover:bg-neutral-200 transition" />}
            <a href="#como-funciona" className="inline-flex min-h-[52px] items-center justify-center border border-white/50 text-white text-sm font-black uppercase tracking-[0.08em] px-8 py-4 rounded-full hover:bg-white hover:text-black transition">
              {t("Como funciona", "了解模式")}
            </a>
          </div>
          <p className="mt-5 text-xs text-white/50">
            {t("Cadastro gratuito · Sem compra de estoque · Envio local de São Paulo",
               "免费注册 · 无需囤货 · 圣保罗本地发货")}
          </p>
        </div>
      </section>
    ),
    mode: (
      <section key="mode" id="como-funciona" className={sectionCls}>
        <p className={eyebrowCls}>{t("O modelo", "模式介绍")}</p>
        <h2 className={h2Cls}>{t(cfg.modeTitlePt, cfg.modeTitleZh)}</h2>
        <p className="mt-4 max-w-3xl leading-relaxed text-neutral-600">{t(cfg.modeTextPt, cfg.modeTextZh)}</p>
        <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([title, desc], i) => (
            <li key={title} className="border border-neutral-200 p-5">
              <span className="text-3xl font-black text-neutral-200">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-2 font-black uppercase tracking-[0.04em]">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-500">{desc}</p>
            </li>
          ))}
        </ol>
      </section>
    ),
    advantages: (
      <section key="advantages" className="bg-neutral-50">
        <div className={sectionCls}>
          <p className={eyebrowCls}>{t("Vantagens", "合作优势")}</p>
          <h2 className={h2Cls}>{t("Por que ser parceiro", "为什么做 PEIRUMAN 代理")}</h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cfg.advantages.map(a => (
              <article key={a.titlePt} className="bg-white border border-neutral-200 p-5">
                <h3 className="font-black uppercase tracking-[0.04em]">{t(a.titlePt, a.titleZh)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-500">{t(a.descPt, a.descZh)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    ),
    categories: (
      <section key="categories" className={sectionCls}>
        <p className={eyebrowCls}>{t("Catálogo", "商品分类")}</p>
        <h2 className={h2Cls}>{t("O que você pode vender", "你可以卖什么")}</h2>
        {shownCategories.length > 0 && (
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shownCategories.map(c => (
              <Link key={c.id} href={`/produtos?categoria=${c.slug}`}
                className="group relative block overflow-hidden bg-neutral-900 aspect-[4/3]">
                {c.imageUrl
                  ? <img src={c.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70 transition group-hover:scale-105" />
                  : <span aria-hidden className="absolute inset-0 bg-gradient-to-br from-neutral-700 to-black" />}
                <span className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <span className="block font-black uppercase tracking-[0.06em]">{zh ? c.nameZh : c.namePt}</span>
                  <span className="mt-0.5 block text-xs text-white/70">
                    {t("Ver produtos →", "查看商品 →")}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
        <div className="mt-6 flex flex-col gap-4 border border-neutral-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-black uppercase tracking-[0.04em]">
              {t("Veja uma loja de parceiro", "看看代理商城长什么样")}
            </h3>
            <p className="mt-1 text-sm text-neutral-500">
              {demo?.status === "approved"
                ? t("Loja de demonstração: é assim que a sua loja pode ficar, com seu nome e seus produtos.",
                    "演示店铺：你的店铺开通后就是这样，带你的店名和选品。")
                : t("Sua loja própria é ativada após o cadastro e a aprovação como parceiro.",
                    "注册并通过代理审核后，即可开通你的专属商城。")}
            </p>
          </div>
          <Link href={demoHref} className={`${ghostBtnCls} shrink-0`}>
            {demo?.status === "approved" ? t("Ver loja demo", "查看演示店铺") : t("Conhecer a revenda", "了解代理中心")}
          </Link>
        </div>
      </section>
    ),
    strength: (
      <section key="strength" className="bg-black text-white">
        <div className={`${sectionCls} grid gap-8 lg:grid-cols-2 lg:items-center`}>
          <div className="relative overflow-hidden aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[360px]">
            {cfg.strengthImageUrl
              ? <img src={cfg.strengthImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
              : <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-neutral-700 via-neutral-900 to-black" />}
            <span className="absolute bottom-4 left-4 text-[11px] font-black uppercase tracking-[0.28em] text-white/70">
              PEIRUMAN · São Paulo
            </span>
          </div>
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.28em] text-white/50">
              {t("Estrutura PEIRUMAN", "总部实力")}
            </p>
            <h2 className={h2Cls}>{t(cfg.strengthTitlePt, cfg.strengthTitleZh)}</h2>
            <p className="mt-4 leading-relaxed text-white/75">{t(cfg.strengthTextPt, cfg.strengthTextZh)}</p>
            <ul className="mt-6 space-y-4">
              {cfg.strengthPoints.map(p => (
                <li key={p.titlePt} className="border-t border-white/15 pt-4">
                  <h3 className="font-black uppercase tracking-[0.04em]">{t(p.titlePt, p.titleZh)}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-white/60">{t(p.descPt, p.descZh)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    ),
    calculator: (
      <section key="calculator" className={sectionCls}>
        <p className={eyebrowCls}>{t("Comissões", "佣金试算")}</p>
        <h2 className={h2Cls}>{t("Quanto você pode ganhar", "你能赚多少")}</h2>
        <p className="mt-4 max-w-3xl leading-relaxed text-neutral-600">
          {t("Simule com o preço de venda e o volume mensal. Sua taxa sobe conforme o nível de parceiro:",
             "输入售价和月销量试算，代理等级越高佣金率越高：")}{" "}
          {levels.map(l => `${zh ? l.nameZh : l.namePt} ${Math.round(l.rate * 1000) / 10}%`).join(" · ")}
        </p>
        <div className="mt-8 border border-neutral-200 p-5 sm:p-7">
          <CommissionCalculator zh={zh} levels={levels} />
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          {[
            [t(`Disponível em ${waitDays} dias`, `签收 ${waitDays} 天可提现`),
             t("A comissão libera após a entrega ao cliente e o prazo de troca.",
               "客户签收并过退换期后，佣金转为可提现。")],
            [t("Saque via Pix", "Pix 提现"),
             t(`Saque para sua chave Pix a partir de ${brl(withdrawMin)}.`,
               `提现到你的 Pix 账户，最低 ${brl(withdrawMin)} 起。`)],
            [t("Devolução estorna", "退款扣回"),
             t("Pedido devolvido ou reembolsado estorna a comissão correspondente.",
               "订单退货或退款时，对应佣金自动扣回。")],
          ].map(([title, desc]) => (
            <div key={title} className="border border-neutral-200 p-4">
              <h3 className="font-black uppercase tracking-[0.04em]">{title}</h3>
              <p className="mt-1 text-neutral-500">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    ),
    video: cfg.videos.length ? (
      <section key="video" className="bg-neutral-50">
        <div className={sectionCls}>
          <p className={eyebrowCls}>{t("Aprenda", "教学视频")}</p>
          <h2 className={h2Cls}>{t("Como começar, passo a passo", "手把手教你开店")}</h2>
          {cfg.videos.length ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {cfg.videos.map(url => {
                const embed = parceirosVideoEmbed(url);
                if (!embed) return null;
                return (
                  <div key={url} className="relative aspect-video overflow-hidden bg-black">
                    {embed.kind === "youtube"
                      ? <iframe src={embed.src} title={t("Vídeo tutorial PEIRUMAN", "PEIRUMAN 教学视频")}
                          className="absolute inset-0 h-full w-full" loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen />
                      : <video src={embed.src} controls preload="metadata" className="absolute inset-0 h-full w-full" />}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>
    ) : null,
    testimonials: (
      <section key="testimonials" className={sectionCls}>
        <p className={eyebrowCls}>{t("Depoimentos", "代理评价")}</p>
        <h2 className={h2Cls}>{t("Quem já vende com a PEIRUMAN", "代理们怎么说")}</h2>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cfg.testimonials.map((item, i) => (
            <figure key={i} className="border border-neutral-200 p-5">
              <blockquote className="leading-relaxed text-neutral-700">“{t(item.textPt, item.textZh)}”</blockquote>
              <figcaption className="mt-3 text-sm font-black uppercase tracking-[0.06em]">
                {t(item.namePt, item.nameZh)}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    ),
    faq: (
      <section key="faq" className={sectionCls}>
        <p className={eyebrowCls}>FAQ</p>
        <h2 className={h2Cls}>{t("Perguntas frequentes", "常见问题")}</h2>
        <div className="mt-8 divide-y divide-neutral-200 border-y border-neutral-200">
          {cfg.faq.map((f, i) => (
            <details key={i} className="group py-1">
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-bold [&::-webkit-details-marker]:hidden">
                {t(f.qPt, f.qZh)}
                <span aria-hidden className="text-xl font-light transition group-open:rotate-45">+</span>
              </summary>
              <p className="pb-4 leading-relaxed text-neutral-600">{t(f.aPt, f.aZh)}</p>
            </details>
          ))}
        </div>
        {whatsapp && (
          <a href={`https://wa.me/${whatsapp}?text=${waText}`} target="_blank" rel="noreferrer"
            className="mt-6 inline-flex min-h-[48px] items-center justify-center bg-[#25D366] text-white text-sm font-black uppercase tracking-[0.08em] px-7 py-3.5 rounded-full hover:brightness-95 transition">
            {t("Falar no WhatsApp", "WhatsApp 咨询")}
          </a>
        )}
      </section>
    ),
    cta: (
      <section key="cta" className="bg-neutral-50">
        <div className={`${sectionCls} text-center`}>
          <h2 className={h2Cls}>{t("Pronto para começar?", "准备好开始了吗？")}</h2>
          <p className="mx-auto mt-4 max-w-xl leading-relaxed text-neutral-600">
            {t("Cadastre-se como parceiro, monte sua loja e comece a vender sem estoque.",
               "注册代理账号，开通你的商城，零囤货开始卖货。")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {isAgent
              ? <Link href="/agent" className={primaryBtnCls}>{t("Abrir meu painel", "进入代理后台")}</Link>
              : <ParceirosRegisterLink label={t("Quero ser parceiro", "申请成为代理")} className={primaryBtnCls} />}
            {!isAgent && (
              <Link href="/conta?tab=login" className={ghostBtnCls}>{t("Já sou parceiro — entrar", "已是代理，登录")}</Link>
            )}
            <Link href="/agent" className={ghostBtnCls}>{t("Painel do parceiro", "代理后台")}</Link>
          </div>
          <p className="mt-6 text-sm text-neutral-500">
            <Link href="/revenda" className="font-bold text-black underline underline-offset-4">
              {t("Conheça também a Central do Revendedor →", "也可以看看代理中心 →")}
            </Link>
          </p>
        </div>
      </section>
    ),
  };

  const faqLd = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: cfg.faq.map(f => ({
      "@type": "Question", name: t(f.qPt, f.qZh),
      acceptedAnswer: { "@type": "Answer", text: t(f.aPt, f.aZh) },
    })),
  };

  return (
    <div>
      <ParceirosTracker />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd)} />
      {cfg.modules.filter(m => m.visible).map(m => sections[m.id])}
    </div>
  );
}

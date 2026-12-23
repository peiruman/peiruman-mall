import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { WhatsAppFloat } from "@/components/Widgets";
import Pixels from "@/components/Pixels";
import ToastHost from "@/components/Toast";
import CookieBanner from "@/components/CookieBanner";
import MobileNav from "@/components/MobileNav";
import { StorefrontMain, StorefrontOnly, HideMobileOnConta } from "@/components/StorefrontChrome";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLang } from "@/lib/i18n";
import { getSettings, db } from "@/lib/db";
import { normalizeTheme } from "@/lib/theme";
import PixDiscountProvider from "@/components/PixDiscountProvider";
import { applyPixDiscountCopy, formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { applyFreeShippingCopy, freeShippingLabel, freeShippingThresholdFromSettings } from "@/lib/freeShipping";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#000000" };
export async function generateMetadata() {
  const { siteUrl, pageMeta } = await import("@/lib/seo");
  const site = await siteUrl(); const zh = getLang() === "zh";
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixPct = pixDiscountPercentFromSettings(settings);
  const freeThreshold = freeShippingThresholdFromSettings(settings);
  const pixZh = pixPct > 0 ? `，Pix减${formatPixDiscountPercent(pixPct)}%` : "";
  const pixPt = pixPct > 0 ? `Pix -${formatPixDiscountPercent(pixPct)}% e ` : "";
  const m = pageMeta({ site, zh, path: "/",
    title: applyFreeShippingCopy(zh ? `PEIRUMAN 官方商城 — 巴西全境发货${pixZh}` : `PEIRUMAN — Loja Oficial | ${pixPt}frete grátis acima de R$ 99`, freeThreshold, zh),
    description: applyFreeShippingCopy(zh ? `PEIRUMAN 巴西本土商城：时尚、美妆、家居、3C 全品类${pixPct > 0 ? `，Pix付款减${formatPixDiscountPercent(pixPct)}%` : ""}，满 R$99 免邮，7 天无理由退换，全巴西发货。`
      : `PEIRUMAN: moda, beleza, casa e tecnologia com entrega para todo o Brasil.${pixPct > 0 ? ` ${formatPixDiscountPercent(pixPct)}% OFF no Pix,` : ""} frete grátis acima de R$ 99 e troca em até 7 dias.`, freeThreshold, zh),
    keywords: ["PEIRUMAN", "loja online", "comprar online Brasil", "Pix desconto", "frete grátis"] });
  return { ...m,
    // fb:app_id：后台填了 Meta App ID 后输出，帮助 Meta 把域名与应用关联（分享调试/网站校验）
    ...(settings.metaAppId ? { other: { "fb:app_id": settings.metaAppId } } : {}),
    icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/favicon.png", type: "image/png", sizes: "512x512" }], apple: "/favicon.png" } };
}
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = getLang();
  let settings: Record<string, string> = {};
  let categories: any[] = [];
  // 全部两级类目，Header 组装 mega 菜单
  try { settings = await getSettings(); categories = await db.category.findMany({ where: { active: true }, orderBy: { sort: "asc" } });
    const counts = await db.product.groupBy({ by: ["categoryId"], where: { active: true }, _count: { _all: true } });
    const countOf = (id: string) => counts.find(c => c.categoryId === id)?._count._all || 0;
    categories = categories.map((c: any) => ({ ...c, productCount: countOf(c.id) + categories.filter((k: any) => k.parentId === c.id).reduce((s: number, k: any) => s + countOf(k.id), 0) }));
  } catch {}
  const pixDiscountPercent = pixDiscountPercentFromSettings(settings);
  const freeShippingThreshold = freeShippingThresholdFromSettings(settings);
  const announcementRaw = lang === "zh" ? settings.announcementZh : settings.announcementPt;
  const announcement = announcementRaw ? applyFreeShippingCopy(applyPixDiscountCopy(announcementRaw, pixDiscountPercent, lang === "zh"), freeShippingThreshold, lang === "zh") : "";
  const pathname = headers().get("x-pathname") || "";
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/agent" || pathname.startsWith("/agent/");
  // Meta 抓取器豁免维护重定向：WhatsApp 网站校验抓到维护页会判无法打开
  if (settings.maintenanceMode === "1" && headers().get("x-meta-crawler") !== "1" && !isAdmin && !pathname.startsWith("/conta") && pathname !== "/manutencao")
    redirect("/manutencao");
  return (
    <html lang={lang === "zh" ? "zh-CN" : "pt-BR"} data-theme={normalizeTheme(settings.theme)}>
      <body>
        <link rel="preconnect" href="https://down-br.img.susercontent.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://down-br.img.susercontent.com" />
        <PixDiscountProvider percent={pixDiscountPercent} freeShippingThreshold={freeShippingThreshold}>
        {/* /admin 与 /agent 独立后台：不渲染商城 Header/导航/公告条/页脚；StorefrontOnly 负责软导航时同步隐藏 */}
        {!isAdmin && <StorefrontOnly><Header lang={lang} logoUrl={settings.logoUrl} categories={JSON.parse(JSON.stringify(categories))} announcement={announcement || (lang === "zh"
          ? `${pixDiscountPercent > 0 ? `Pix付款减${formatPixDiscountPercent(pixDiscountPercent)}% · ` : ""}${freeShippingLabel(freeShippingThreshold, true)} · 巴西全境发货`
          : `${pixDiscountPercent > 0 ? `${formatPixDiscountPercent(pixDiscountPercent)}% OFF no Pix · ` : ""}${freeShippingLabel(freeShippingThreshold, false)} · Enviamos para todo o Brasil`)} /></StorefrontOnly>}
        <StorefrontMain>{children}</StorefrontMain>
        {!isAdmin && <StorefrontOnly>
          <HideMobileOnConta><div className="print:hidden"><Footer lang={lang} settings={settings} /></div></HideMobileOnConta>
          <HideMobileOnConta><div className="print:hidden"><WhatsAppFloat /></div></HideMobileOnConta>
          <Pixels />
          <CookieBanner lang={lang} />
          <div className="print:hidden"><MobileNav lang={lang} /></div>
        </StorefrontOnly>}
      <ToastHost />
        </PixDiscountProvider>
      </body>
    </html>
  );
}

import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";
export const revalidate = 3600;
export default async function robots(): Promise<MetadataRoute.Robots> {
  const site = await siteUrl();
  const disallow = ["/admin", "/agent", "/api", "/carrinho", "/checkout", "/conta", "/pedido",
    "/pagar", "/recuperar", "/etiquetas", "/manutencao", "/loja"];
  return { host: site, sitemap: `${site}/sitemap.xml`,
    rules: [
      // Meta 抓取器显式放行：WhatsApp 开通/分享调试校验网站时用 facebookexternalhit 抓首页，
      // 排在 * 之前明确 Allow，避免被任何默认规则误伤
      { userAgent: ["facebookexternalhit", "Facebot", "meta-externalagent", "meta-externalfetcher", "facebookcatalog"],
        allow: "/", disallow },
      { userAgent: "*", allow: "/", disallow },
    ] };
}

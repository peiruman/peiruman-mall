import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { siteUrl, abs } from "@/lib/seo";
export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await siteUrl();
  const [products, categories] = await Promise.all([
    db.product.findMany({ where: { active: true }, select: { slug: true, createdAt: true, imageUrl: true } }).catch(() => []),
    db.category.findMany({ where: { active: true }, select: { slug: true, imageUrl: true } }).catch(() => [])]);
  return [
    { url: site, priority: 1, changeFrequency: "daily" },
    { url: `${site}/produtos`, priority: 0.9, changeFrequency: "daily" },
    { url: `${site}/produtos?oferta=1`, priority: 0.8, changeFrequency: "daily" },
    { url: `${site}/parceiros`, priority: 0.7, changeFrequency: "weekly" },
    { url: `${site}/revenda`, priority: 0.6, changeFrequency: "weekly" },
    { url: `${site}/atendimento`, priority: 0.5, changeFrequency: "monthly" },
    { url: `${site}/sobre`, priority: 0.5, changeFrequency: "monthly" },
    { url: `${site}/faq`, priority: 0.5, changeFrequency: "monthly" },
    ...categories.map(c => ({ url: `${site}/produtos?categoria=${c.slug}`, priority: 0.8,
      changeFrequency: "daily" as const, ...(c.imageUrl ? { images: [abs(site, c.imageUrl)] } : {}) })),
    ...products.map(p => ({ url: `${site}/produto/${encodeURIComponent(p.slug)}`, lastModified: p.createdAt, priority: 0.7,
      changeFrequency: "weekly" as const, ...(p.imageUrl ? { images: [abs(site, p.imageUrl)] } : {}) })),
    ...["trocas", "privacidade", "entrega", "termos"].map(s => ({ url: `${site}/politicas/${s}`, priority: 0.3, changeFrequency: "monthly" as const })),
  ];
}

import type { Metadata } from "next";
import { getSettings } from "./db";

// SEO 统一工具：站点 URL、canonical、OG/Twitter、JSON-LD
export async function siteUrl(): Promise<string> {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const u = (s.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "https://peiruman.com.br").replace(/\/$/, "");
  // 生产环境绝不能把 localhost 写进 canonical/sitemap
  return process.env.NODE_ENV === "production" && /localhost|127\.0\.0\.1/.test(u) ? "https://peiruman.com.br" : u;
}
export function abs(site: string, path?: string | null): string {
  if (!path) return `${site}/images/hero-poster.jpg`;
  if (/^https?:\/\//.test(path)) return path;
  return `${site}${path.startsWith("/") ? "" : "/"}${path}`;
}
export const clip = (s: string, n = 155) => {
  const t = (s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
export function pageMeta(o: {
  site: string; title: string; description: string; path: string;
  image?: string | null; zh?: boolean; keywords?: string[]; type?: "website" | "article"; noindex?: boolean;
}): Metadata {
  const url = abs(o.site, o.path);
  const img = abs(o.site, o.image);
  return {
    metadataBase: new URL(o.site),
    title: o.title,
    description: clip(o.description),
    keywords: o.keywords,
    alternates: { canonical: url },
    robots: o.noindex ? { index: false, follow: true } : { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" as const, "max-snippet": -1 } },
    openGraph: {
      title: o.title, description: clip(o.description), url, siteName: "PEIRUMAN",
      type: o.type || "website", locale: o.zh ? "zh_CN" : "pt_BR",
      images: [{ url: img, width: 1200, height: 630, alt: o.title }],
    },
    twitter: { card: "summary_large_image", title: o.title, description: clip(o.description), images: [img] },
  };
}
export function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

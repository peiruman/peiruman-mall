import { db } from "@/lib/db";
// Google Merchant Center 产品 feed：提交此 URL 到 Merchant Center
export const dynamic = "force-dynamic";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export async function GET() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://peiruman.com.br" : "http://localhost:3000");
  const products = await db.product.findMany({ where: { active: true }, include: { category: true } });
  const items = products.map(p => `
    <item>
      <g:id>${p.id}</g:id>
      <g:title>${esc(p.namePt)}</g:title>
      <g:description>${esc(p.descPt || p.namePt)}</g:description>
      <g:link>${site}/produto/${p.slug}</g:link>
      <g:image_link>${p.imageUrl.startsWith("http") ? p.imageUrl : site + p.imageUrl}</g:image_link>
      <g:price>${p.price.toFixed(2)} BRL</g:price>
      <g:sale_price>${(p.price * 0.9).toFixed(2)} BRL</g:sale_price>
      <g:availability>${p.stock > 0 ? "in_stock" : "out_of_stock"}</g:availability>
      <g:brand>PEIRUMAN</g:brand>
      <g:condition>new</g:condition>
      <g:product_type>${esc(p.category.namePt)}</g:product_type>
    </item>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>PEIRUMAN</title>
    <link>${site}</link>
    <description>PEIRUMAN loja oficial</description>${items}
  </channel>
</rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

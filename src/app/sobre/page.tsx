import Link from "next/link";
import { getLang } from "@/lib/i18n";
import { getSettings } from "@/lib/db";
import { siteUrl, pageMeta, jsonLd } from "@/lib/seo";
import { orgLd } from "@/lib/geo";
import { formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const zh = getLang() === "zh";
  return pageMeta({ site: await siteUrl(), zh, path: "/sobre",
    title: zh ? "关于 PEIRUMAN | 巴西在线商城" : "Sobre a PEIRUMAN | Loja online brasileira",
    description: zh ? "PEIRUMAN 是巴西本土在线商城，多品类商品，Pix/分期/boleto，7天退货，代理一件代发。"
      : "A PEIRUMAN é uma loja online brasileira: Pix, cartão parcelado e boleto, devolução em 7 dias e revenda com dropshipping." });
}
export default async function Sobre() {
  const zh = getLang() === "zh";
  const [site, s] = await Promise.all([siteUrl(), getSettings().catch(() => ({} as Record<string,string>))]);
  const pixDiscountPercent = pixDiscountPercentFromSettings(s);
  const ld = { "@context": "https://schema.org", "@graph": [orgLd(site, s, zh),
    { "@type": "AboutPage", url: `${site}/sobre`, name: zh ? "关于 PEIRUMAN" : "Sobre a PEIRUMAN",
      about: { "@id": `${site}/#organization` } }] };
  const rows: [string,string][] = zh ? [
    ["我们是谁","PEIRUMAN 是巴西本土在线商城（peiruman.com.br），面向巴西消费者销售时尚、美妆、家居、3C 等多品类商品，巴西全境发货。"],
    ["付款方式", pixDiscountPercent > 0 ? `Pix（减${formatPixDiscountPercent(pixDiscountPercent)}%）、信用卡分期（结账页展示总价）和 boleto，通过 Mercado Pago 收款。` : "Pix、信用卡分期（结账页展示总价）和 boleto，通过 Mercado Pago 收款。"],
    ["退货保障","签收后 7 天内无理由退货（巴西消费者法 CDC 第 49 条）。"],
    ["代理一件代发","代理完成 CPF/CNPJ 实名后一键铺货开专属店铺，总部打包发货，佣金 Pix 提现，代理无需囤货。"],
  ] : [
    ["Quem somos","A PEIRUMAN é uma loja online brasileira (peiruman.com.br) de moda, beleza, casa e tecnologia, com envio para todo o Brasil."],
    ["Pagamento", pixDiscountPercent > 0 ? `Pix com ${formatPixDiscountPercent(pixDiscountPercent)}% de desconto, cartão de crédito parcelado com total exibido no checkout e boleto, via Mercado Pago.` : "Pix, cartão de crédito parcelado com total exibido no checkout e boleto, via Mercado Pago."],
    ["Devolução garantida","Devolução em até 7 dias após o recebimento, sem precisar justificar (CDC, art. 49)."],
    ["Revenda com dropshipping","Revendedores validados por CPF/CNPJ montam a loja em 1 clique; a PEIRUMAN embala e envia, e a comissão é paga via Pix, sem estoque para o revendedor."],
  ];
  return <div className="max-w-3xl mx-auto px-4 py-12">
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
    <h1 className="text-3xl font-black">{zh ? "关于 PEIRUMAN" : "Sobre a PEIRUMAN"}</h1>
    <div className="mt-8 space-y-8">
      {rows.map(([h, p]) => <section key={h}><h2 className="text-xl font-black">{h}</h2>
        <p className="mt-2 text-gray-600">{p}</p></section>)}
    </div>
    {(s.companyName?.trim() || s.cnpj?.trim()) && <p className="mt-10 text-sm text-gray-500">
      {s.companyName?.trim()}{s.cnpj?.trim() ? ` · CNPJ ${s.cnpj.trim()}` : ""}</p>}
    <div className="mt-8 flex gap-3 flex-wrap">
      <Link href="/produtos" className="bg-black text-white font-bold px-6 py-3 rounded-full">{zh ? "逛商城" : "Ver produtos"}</Link>
      <Link href="/revenda" className="border font-bold px-6 py-3 rounded-full">{zh ? "成为代理" : "Quero revender"}</Link>
      <Link href="/faq" className="border font-bold px-6 py-3 rounded-full">FAQ</Link>
    </div>
  </div>;
}

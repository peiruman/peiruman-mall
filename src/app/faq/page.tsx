import Link from "next/link";
import { getLang } from "@/lib/i18n";
import { siteUrl, pageMeta, jsonLd } from "@/lib/seo";
import { FAQS, faqLd } from "@/lib/geo";
export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const zh = getLang() === "zh";
  return pageMeta({ site: await siteUrl(), zh, path: "/faq",
    title: zh ? "常见问题 FAQ | PEIRUMAN" : "Perguntas frequentes (FAQ) | PEIRUMAN",
    description: zh ? "PEIRUMAN 付款（Pix/分期/boleto）、7天退货、订单查询与代理一件代发常见问题。"
      : "Pagamento (Pix, cartão parcelado e boleto), devolução em 7 dias, rastreio e revenda na PEIRUMAN." });
}
export default function Faq() {
  const zh = getLang() === "zh";
  return <div className="max-w-3xl mx-auto px-4 py-12">
    <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(zh))} />
    <h1 className="text-3xl font-black">{zh ? "常见问题" : "Perguntas frequentes"}</h1>
    <div className="mt-8 space-y-3">
      {FAQS[zh ? "zh" : "pt"].map(([q, a]) => <details key={q} open className="border rounded-2xl bg-white p-4">
        <summary className="font-bold cursor-pointer">{q}</summary><p className="mt-2 text-gray-600 text-sm">{a}</p></details>)}
    </div>
    <p className="mt-8 text-sm text-gray-500">{zh ? "没找到答案？" : "Não achou sua resposta?"}{" "}
      <Link href="/atendimento" className="underline font-bold">{zh ? "联系客服" : "Fale com o atendimento"}</Link></p>
  </div>;
}

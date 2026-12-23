import Link from "next/link";
import { getLang } from "@/lib/i18n";
import { getSettings } from "@/lib/db";
import { formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
export const dynamic = "force-dynamic";
export default async function Support() {
  const zh = getLang() === "zh";
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const wa = (s.whatsapp || process.env.NEXT_PUBLIC_WHATSAPP || "").replace(/\D/g, "");
  const pixDiscountPercent = pixDiscountPercentFromSettings(s);
  const faqs = zh ? [
    ["怎么查订单和物流？", "在订单查询页输入订单号+下单邮箱或手机，即可看进度与物流轨迹。"],
    ["7天退换怎么办理？", "收货7天内在订单查询页申请退货，审核通过后寄回，质检通过退款（CDC 第49条）。"],
    ["付款方式有哪些？", pixDiscountPercent > 0 ? `Pix（减${formatPixDiscountPercent(pixDiscountPercent)}%）、信用卡分期（展示总价）、boleto。` : "Pix、信用卡分期（展示总价）、boleto。"],
    ["怎么做代理赚钱？", "注册代理并完成 CPF/CNPJ 实名，一件铺货生成专属店铺，佣金 Pix 提现。"],
  ] : [
    ["Como rastreio meu pedido?", "Na página de rastreio, informe o número do pedido + e-mail ou celular."],
    ["Como funciona a troca em 7 dias?", "Solicite na página do pedido em até 7 dias após o recebimento (CDC art. 49)."],
    ["Quais formas de pagamento?", pixDiscountPercent > 0 ? `Pix (-${formatPixDiscountPercent(pixDiscountPercent)}%), cartão parcelado com total exibido e boleto.` : "Pix, cartão parcelado com total exibido e boleto."],
    ["Como viro revendedor?", "Cadastre-se, valide CPF/CNPJ e monte sua loja em 1 clique. Comissão via Pix."],
  ];
  return <div className="max-w-3xl mx-auto px-4 py-12">
    <h1 className="text-3xl font-black">🎧 {zh ? "客服中心" : "Central de atendimento"}</h1>
    <div className="mt-6 flex gap-3 flex-wrap">
      {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="bg-green-500 text-white font-bold px-6 py-3 rounded-full">💬 WhatsApp</a>}
      {s.supportEmail && <a href={`mailto:${s.supportEmail}`} className="border font-bold px-6 py-3 rounded-full">✉️ {s.supportEmail}</a>}
      <Link href="/pedido" className="border font-bold px-6 py-3 rounded-full">{zh ? "订单查询" : "Rastrear pedido"}</Link>
    </div>
    {s.serviceHours && <p className="mt-3 text-sm text-gray-500">{zh ? "服务时间" : "Horário"}: {s.serviceHours}</p>}
    <div className="mt-8 space-y-3">
      {faqs.map(([q, a]) => <details key={q} className="border rounded-2xl bg-white p-4">
        <summary className="font-bold cursor-pointer">{q}</summary><p className="mt-2 text-gray-600 text-sm">{a}</p></details>)}
    </div>
  </div>;
}

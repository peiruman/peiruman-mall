import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import RestoreCart from "@/components/RestoreCart";
export const dynamic = "force-dynamic";
// 草稿订单付款链接：恢复购物车+草稿优惠进结账付款
export default async function PayDraftPage({ params }: any) {
  const draft = await db.draftOrder.findUnique({ where: { token: params.token } });
  const valid = draft && ["draft", "sent"].includes(draft.status) && (!draft.expiresAt || draft.expiresAt > new Date());
  if (!valid)
    return <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <h1 className="text-2xl font-black">Link de pagamento expirado / 付款链接已失效</h1>
      <p className="mt-2 text-gray-500">{draft?.orderCode ? `Pedido já criado: ${draft.orderCode}` : "Fale com a loja para um novo link."}</p>
      <a href="/produtos" className="inline-block mt-5 bg-brand text-white font-bold px-7 py-3 rounded-full">Ver produtos / 去逛产品</a></div>;
  const items = JSON.parse(draft.itemsJson || "[]");
  return <div className="max-w-xl mx-auto px-4 py-14">
    <h1 className="text-3xl font-black">Pedido {draft.code}</h1>
    <div className="mt-5 border rounded-2xl p-5 space-y-2">
      {items.map((i: any, idx: number) => <div key={idx} className="flex justify-between text-sm">
        <span>{i.qty}x {i.name}</span><span>{brl(i.price * i.qty)}</span></div>)}
      {draft.discount > 0 && <div className="flex justify-between text-sm text-green-700"><span>Desconto</span><span>-{brl(draft.discount)}</span></div>}
      <div className="flex justify-between font-black border-t pt-2"><span>Total (sem frete)</span><span>{brl(draft.subtotal - draft.discount)}</span></div>
      {draft.note && <p className="text-sm text-gray-500">{draft.note}</p>}
    </div>
    <RestoreCart items={items} token={draft.token} kind="draft" discount={draft.discount}
      prefill={{ name: draft.customerName, email: draft.customerEmail, phone: draft.customerPhone }} />
  </div>;
}

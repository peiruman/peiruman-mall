"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { brl } from "@/lib/utils";
import { TrackingTimeline } from "@/components/OrderManager";
import { RETURN_REASONS, RETURN_TYPES, CDC_COPY, returnDeadline } from "@/lib/returns";
const CARRIER_LABEL: Record<string, string> = { correios: "Correios", loggi: "Loggi", jadlog: "Jadlog",
  total: "Total Express", azul: "Azul Cargo Express", kangu: "Kangu", outra: "Transportadora" };
function TrackOrderInner() {
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  const params = useSearchParams();
  const [code, setCode] = useState(params.get("code") || ""); const [email, setEmail] = useState("");
  const [order, setOrder] = useState<any>(null); const [msg, setMsg] = useState("");
  const [ret, setRet] = useState<any>(null); const [reason, setReason] = useState(""); const [reasonCode, setReasonCode] = useState("arrependimento"); const [returnType, setReturnType] = useState("return_refund");
  const [refundMethod, setRefundMethod] = useState("original"); const [retTrack, setRetTrack] = useState("");
  const loadReturn = async (orderCode: string, em: string) => {
    const d = await (await fetch(`/api/returns?orderCode=${encodeURIComponent(orderCode)}&email=${encodeURIComponent(em)}`)).json();
    setRet(d.ok ? d : null);
  };
  const search = async (e: any) => {
    e.preventDefault();
    const res = await fetch(`/api/orders/track?code=${encodeURIComponent(code)}&email=${encodeURIComponent(email)}`);
    const data = await res.json();
    if (data.ok) { setOrder(data.order); setMsg(""); loadReturn(data.order.code, email); } else { setOrder(null); setMsg(data.error); }
  };
  const statusMap: any = { created: zh ? "已创建" : "Criado", paid: zh ? "已付款" : "Pago", shipped: zh ? "已发货" : "Enviado", delivered: zh ? "已送达" : "Entregue", cancelled: zh ? "已取消" : "Cancelado", refunded: zh ? "已退款" : "Reembolsado" };
  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-black">{zh ? "订单查询" : "Rastrear pedido"}</h1>
      <form onSubmit={search} className="mt-6 space-y-3">
        <input required value={code} onChange={e => setCode(e.target.value)} placeholder={zh ? "订单号（如 PM...）" : "Número do pedido (PM...)"} className="w-full border rounded-xl px-4 py-3 uppercase" />
        <input required value={email} onChange={e => setEmail(e.target.value)} placeholder={zh ? "下单邮箱或手机" : "E-mail ou celular do pedido"} className="w-full border rounded-xl px-4 py-3" />
        <button className="w-full bg-brand text-white font-bold py-4 rounded-full">{zh ? "查询" : "Buscar"}</button>
      </form>
      {msg && <p className="mt-4 text-red-600 text-sm">{msg}</p>}
      {order && <div className="mt-6 border rounded-2xl p-5 space-y-2 text-sm">
        <div className="flex justify-between"><b>{order.code}</b><span className="bg-cream text-brand font-bold px-3 py-1 rounded-full">{statusMap[order.status] || order.status}</span></div>
        {order.status === "created" && <button className="mt-3 border border-red-300 text-red-600 font-bold px-4 py-2 rounded-full text-sm" onClick={async () => { if (!confirm(zh ? "确认取消未付款订单？" : "Cancelar pedido não pago?")) return; const d = await (await fetch("/api/orders/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: order.code, email }) })).json(); if (d.ok) { setMsg(zh ? "订单已取消" : "Pedido cancelado"); setOrder({ ...order, status: "cancelled" }); } else setMsg(d.error); }}>{zh ? "取消订单（未付款）" : "Cancelar pedido"}</button>}
        {order.items.map((i: any) => <div key={i.id} className="flex justify-between"><span>{i.qty}x {i.name}{i.variantName ? ` (${i.variantName})` : ""}</span><span>{brl(i.unitPrice * i.qty)}</span></div>)}
        <div className="border-t pt-2 flex justify-between font-black"><span>Total</span><span>{brl(order.total)}</span></div>
        {order.trackingCode && <p>🚚 {CARRIER_LABEL[order.carrier || "correios"] || order.carrier} · {zh ? "物流单号" : "Código de rastreio"}: <b>{order.trackingCode}</b>
          {order.trackingUrl && <> · <a className="text-blue-700 underline" href={order.trackingUrl} target="_blank" rel="noreferrer">{zh ? "在物流商官网跟踪 ↗" : "Rastrear na transportadora ↗"}</a></>}</p>}
        <TrackingTimeline events={order.trackingEvents || []} zh={zh} />
        <p className="text-gray-400">{zh ? "付款状态" : "Pagamento"}: {order.paymentStatus} · {order.paymentMethod}</p>
        <div className="border-t pt-3 mt-2">
          <div className="font-bold">↩️ {zh ? "退货退款" : "Devolução e reembolso"}</div>
          <p className="text-xs text-gray-500 mt-1">{zh ? CDC_COPY.zh : CDC_COPY.pt}</p>
          {order.deliveredAt && (() => { const dl = returnDeadline(order.deliveredAt); const left = Math.ceil((dl!.getTime() - Date.now()) / 864e5);
            return <p className={`text-xs font-bold mt-1 ${left >= 0 ? "text-green-700" : "text-red-600"}`}>
              {zh ? `签收 ${new Date(order.deliveredAt).toLocaleDateString("zh-CN")} · 退货截止 ${dl!.toLocaleDateString("zh-CN")}${left >= 0 ? `（还剩 ${left} 天）` : "（已过期，请联系客服）"}`
                  : `Entregue em ${new Date(order.deliveredAt).toLocaleDateString("pt-BR")} · prazo até ${dl!.toLocaleDateString("pt-BR")}${left >= 0 ? ` (${left} dias restantes)` : " (prazo encerrado)"}`}</p>; })()}
          {ret ? <div className="mt-1 space-y-1">
            <div>{zh ? "退货单" : "Devolução"} <b>{ret.return.code}</b> · {zh ? ret.return.typeLabelZh : ret.return.typeLabelPt} · {zh ? ret.return.reasonLabelZh : ret.return.reasonLabelPt} · {zh ? (ret.return.statusLabelZh || ret.return.status) : (ret.return.statusLabelPt || ret.return.status)} · {brl(ret.return.refundAmount)}
              {ret.return.rejectReason && <> · {ret.return.rejectReason}</>}</div>
            {ret.walletBalance > 0 && <div>{zh ? "钱包余额" : "Saldo na carteira"}: <b>{brl(ret.walletBalance)}</b></div>}
            {ret.return.returnType !== "refund_only" && ["approved", "returning"].includes(ret.return.status) && <div className="flex gap-2 mt-2">
              <input value={retTrack} onChange={e => setRetTrack(e.target.value)} placeholder={zh ? "寄回物流单号" : "Código de rastreio da devolução"} className="border rounded-full px-3 py-1.5 flex-1 min-w-0" />
              <button className="bg-brand text-white font-bold px-4 rounded-full" onClick={async () => {
                const d = await (await fetch("/api/returns", { method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "return.tracking", code: ret.return.code, email, trackingCode: retTrack }) })).json();
                if (d.ok) loadReturn(order.code, email); else alert(d.error);
              }}>{zh ? "登记寄回" : "Enviar"}</button></div>}
          </div> : ["paid", "shipped", "delivered"].includes(order.status) ? <div className="mt-2 space-y-2">
            <div className="grid sm:grid-cols-2 gap-2">
              <select value={reasonCode} onChange={e => setReasonCode(e.target.value)} className="border rounded-full px-3 py-2 w-full bg-white">
                {RETURN_REASONS.map(r => <option key={r.code} value={r.code}>{zh ? r.zh : r.pt}</option>)}
              </select>
              <select value={returnType} onChange={e => setReturnType(e.target.value)} className="border rounded-full px-3 py-2 w-full bg-white">
                {RETURN_TYPES.map(t => <option key={t.code} value={t.code}>{zh ? t.zh : t.pt}</option>)}
              </select>
            </div>
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder={zh ? "补充说明（选填）" : "Detalhes (opcional)"} className="border rounded-full px-3 py-1.5 w-full" />
            <p className="text-xs text-gray-400">{returnType === "refund_only"
              ? (zh ? "仅退款：审核通过后直接退款，无需寄回商品。" : "Só reembolso: após aprovação, reembolsamos sem precisar devolver.")
              : (zh ? "退货退款：审核通过后寄回，寄回运费商家承担，质检后退款。" : "Devolução: após aprovação, envie o produto com frete por nossa conta; reembolso após inspeção.")}</p>
            <div className="flex gap-2 flex-wrap items-center">
              {[["original", zh ? "原路退款" : "Reembolso original"], ["wallet", zh ? "退到钱包" : "Crédito na carteira"]].map(([v, label]) => (
                <button key={v} onClick={() => setRefundMethod(v)} className={`px-3 py-1 rounded-full border ${refundMethod === v ? "border-brand bg-cream text-brand font-bold" : ""}`}>{label}</button>))}
              <button className="ml-auto bg-brand text-white font-bold px-4 py-1.5 rounded-full" onClick={async () => {
                const d = await (await fetch("/api/returns", { method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ orderCode: order.code, email, reason, reasonCode, returnType, refundMethod }) })).json();
                if (d.ok) loadReturn(order.code, email); else alert(d.error);
              }}>{zh ? "申请退货" : "Solicitar devolução"}</button>
            </div></div> : <p className="text-gray-400 mt-1">{zh ? "订单付款/发货后可申请" : "Disponível após pagamento/envio"}</p>}
        </div>
      </div>}
    </div>
  );
}

export default function TrackOrder() { return <Suspense><TrackOrderInner /></Suspense>; }

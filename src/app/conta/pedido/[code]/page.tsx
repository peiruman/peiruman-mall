"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { brl } from "@/lib/utils";
import { useFreeShippingThreshold } from "@/components/PixDiscountProvider";
import { formatFreeShippingThreshold } from "@/lib/freeShipping";
import CardBrick from "@/components/CardBrick";
import { AccountTopBar } from "@/components/AccountUI";
import { TrackingTimeline } from "@/components/OrderManager";
import { RETURN_REASONS, RETURN_TYPES, CDC_COPY } from "@/lib/returns";
const CARRIER_LABEL: Record<string,string> = { correios:"Correios", loggi:"Loggi", jadlog:"Jadlog", total:"Total Express", azul:"Azul Cargo Express", kangu:"Kangu", outra:"Transportadora" };
const RET_STEPS_REFUND_ONLY: [string,string,string[]][] = [
  ["待审核","Aguardando aprovação",["requested"]],
  ["审核通过","Aprovado",["approved","returning","received","qc_passed","qc_failed"]],
  ["退款完成","Reembolsado",["refunded"]],
];
const RET_STEPS: [string,string,string[]][] = [
  ["待审核","Aguardando aprovação",["requested"]],
  ["审核通过·寄回","Aprovada · envie",["approved"]],
  ["已寄回","A caminho",["returning"]],
  ["商家收到·质检","Recebida · inspeção",["received","qc_passed","qc_failed"]],
  ["退款完成","Reembolsado",["refunded"]],
];

const ST: Record<string, [string, string]> = {
  created: ["待付款", "Aguardando pagamento"], paid: ["已付款·备货中", "Pago · preparando"],
  shipped: ["已发货", "Enviado"], delivered: ["已签收", "Entregue"],
  cancelled: ["已取消", "Cancelado"], refunded: ["已退款", "Reembolsado"],
};
export default function OrderDetail({ params }: { params: { code: string } }) {
  const freeShippingThreshold = useFreeShippingThreshold();
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  const [o, setO] = useState<any>(null); const [err, setErr] = useState("");
  const [method, setMethod] = useState("pix"); const [card, setCard] = useState<any>(null);
  const [pay, setPay] = useState<any>(null); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); const [showRet, setShowRet] = useState(false);
  const [reasonCode, setReasonCode] = useState("arrependimento"); const [returnType, setReturnType] = useState("return_refund");
  const [refundMethod, setRefundMethod] = useState("original"); const [reason, setReason] = useState("");
  const [retTrack, setRetTrack] = useState(""); const [qtys, setQtys] = useState<Record<string,number>>({});
  const reload = () => fetch(`/api/account/orders/${params.code}`).then(r=>r.json()).then(d=>{ if(d.ok) setO(d.order); });
  const cancelOrder = async () => {
    const paid = o.status === "paid";
    if (!confirm(zh ? (paid ? "订单已付款未发货，取消后全额退款待商家审核，确认？" : "确认取消订单？信息填错可取消后重新下单。")
                     : (paid ? "Pedido pago e não enviado: cancelamento gera reembolso integral após aprovação. Confirmar?" : "Cancelar o pedido?"))) return;
    const d = await (await fetch(`/api/account/orders/${params.code}`, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ action:"cancel" }) })).json();
    if (d.ok) { setMsg(zh ? (d.status==="cancelled" ? "订单已取消" : "已提交取消退款申请，进度见下方退货退款") : (d.status==="cancelled" ? "Pedido cancelado" : "Cancelamento solicitado")); reload(); }
    else setMsg(d.error || "Erro");
  };
  const applyReturn = async () => {
    const items = o.items.map((i:any)=>({ orderItemId:i.id, qty: qtys[i.id] ?? i.qty })).filter((i:any)=>i.qty>0);
    if (!items.length) { setMsg(zh?"请选择退货商品":"Selecione os itens"); return; }
    const d = await (await fetch("/api/returns", { method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({ orderCode:o.code, email:o.customerEmail, reason, reasonCode, returnType, refundMethod, items }) })).json();
    if (d.ok) { setMsg(zh?`退货申请已提交（${d.code}），退款 ${brl(d.refundAmount)}`:`Devolução solicitada (${d.code})`); setShowRet(false); reload(); }
    else setMsg(d.error || "Erro");
  };
  const retAction = async (body:any) => {
    const d = await (await fetch("/api/returns", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body) })).json();
    if (d.ok) { setMsg(zh?"已更新":"Atualizado"); reload(); } else setMsg(d.error || "Erro");
  };
  useEffect(() => { fetch(`/api/account/orders/${params.code}`).then(r => r.json())
    .then(d => { if (d.ok) { setO(d.order); setMethod(d.order.method || "pix"); } else setErr(d.error); })
    .catch(() => setErr("Erro")); }, [params.code]);
  // 待付款时轮询：Pix 扫码付完自动刷新为已付款并提示，不用手动刷新
  useEffect(() => {
    if (!o || o.paymentStatus === "paid" || !(o.canPay ?? o.status === "created")) return;
    const t = setInterval(async () => {
      try {
        const d = await (await fetch(`/api/account/orders/${params.code}`, { cache: "no-store" })).json();
        if (d.ok && (d.order.paymentStatus === "paid" || ["paid", "shipped", "delivered"].includes(d.order.status))) {
          setO(d.order); setPay(null);
          setMsg(zh ? "付款成功！订单已确认，商家备货中。" : "Pagamento confirmado! Pedido em preparação.");
        }
      } catch {}
    }, 3000);
    return () => clearInterval(t);
  }, [o?.status, o?.paymentStatus, o?.canPay, params.code]);
  const repay = async () => {
    setBusy(true); setErr("");
    const r = await fetch(`/api/account/orders/${params.code}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method, cardToken: card?.cardToken, paymentMethodId: card?.paymentMethodId, issuerId: card?.issuerId, installments: card?.installments || 1 }) });
    const d = await r.json().catch(() => ({})); setBusy(false);
    if (d.payment) setPay(d.payment);
    if (!d.ok) setErr(d.payment?.error || d.error || "Erro");
    if (d.payment?.status === "approved") setO({ ...o, status: "paid", paymentStatus: "paid" });
  };
  if (err && !o) return <div className="max-w-2xl mx-auto px-4 py-16 text-center"><p className="text-red-600">{err}</p>
    <Link href="/conta?tab=pedidos" className="text-brand font-bold">{zh ? "← 我的订单" : "← Meus pedidos"}</Link></div>;
  if (!o) return <p className="py-16 text-center text-gray-400">{zh ? "加载中..." : "Carregando..."}</p>;
  const a = o.address || {}; const unpaid = o.canPay ?? (o.status === "created" && o.paymentStatus !== "paid");
  const row = (label: string, v: string, bold = false) => (
    <div className={`flex justify-between ${bold ? "text-lg font-black border-t pt-2" : "text-sm"}`}><span>{label}</span><span>{v}</span></div>);
  return (
    <div className="max-w-2xl mx-auto px-4 pb-8 md:py-8 space-y-4 bg-neutral-50 md:bg-transparent min-h-[70vh]">
      <AccountTopBar zh={zh} title={zh ? "订单详情" : "Detalhes do pedido"} />
      <Link href="/conta?tab=pedidos" className="hidden md:inline-flex text-brand font-bold text-sm">← {zh ? "我的订单" : "Meus pedidos"}</Link>
      <div className="flex justify-between flex-wrap gap-2 items-center">
        <h1 className="text-2xl font-black">{o.code}</h1>
        <span className="text-xs font-bold bg-cream text-brand rounded-full px-3 py-1">{o.expired ? (zh ? "待付款·已超时，可重新付款" : "Aguardando pagamento · expirado, pague novamente") : (ST[o.status] || [o.status, o.status])[zh ? 0 : 1]}</span>
      </div>
      <p className="text-xs text-gray-400">{new Date(o.createdAt).toLocaleString(zh ? "zh-CN" : "pt-BR")} · {String(o.method).toUpperCase()}</p>
      <section className="border rounded-2xl p-5 space-y-2">
        <h2 className="font-black">{zh ? "商品" : "Produtos"}</h2>
        {o.items.map((i: any, k: number) => {
          const thumb = <img src={i.imageUrl || "/images/placeholder.svg"} alt={i.name}
            className="w-16 h-20 sm:w-20 sm:h-24 shrink-0 rounded-xl object-cover bg-cream border" loading="lazy" />;
          const title = <>{i.qty}x {i.name}{i.variantName ? ` (${i.variantName})` : ""}{i.color ? ` · ${i.color}` : ""}{i.size ? ` · ${i.size}` : ""}</>;
          return (
          <div key={i.id || k} className="flex gap-3 text-sm py-1">
            {i.slug ? <Link href={`/produto/${i.slug}`} aria-label={i.name} className="shrink-0">{thumb}</Link> : thumb}
            <span className="flex-1 min-w-0">
              {i.slug ? <Link href={`/produto/${i.slug}`} className="font-semibold hover:text-brand hover:underline">{title}</Link> : <span className="font-semibold">{title}</span>}
              <br /><span className="text-gray-400 text-xs">{brl(i.unitPrice)} / {zh ? "件" : "un"}</span>
            </span>
            <span className="font-bold whitespace-nowrap">{brl(i.unitPrice * i.qty)}</span>
          </div>); })}
        <div className="border-t pt-3 space-y-1">
          {row(zh ? "商品小计" : "Subtotal", brl(o.subtotal))}
          {row(zh ? "运费" : "Frete", o.freight === 0 ? (zh ? "免邮" : "Grátis") : brl(o.freight))}
          {o.discount > 0 && row(zh ? `优惠${o.couponCode ? ` (${o.couponCode})` : "（含 Pix 优惠）"}` : `Desconto${o.couponCode ? ` (${o.couponCode})` : " (incl. Pix)"}`, `-${brl(o.discount)}`)}
          {o.walletUsed > 0 && row(zh ? "钱包抵扣" : "Carteira", `-${brl(o.walletUsed)}`)}
          {o.giftCardUsed > 0 && row(zh ? "礼品卡抵扣" : "Vale-presente", `-${brl(o.giftCardUsed)}`)}
          {row(zh ? "总计" : "Total", brl(o.total), true)}
        </div>
        {o.freight > 0 && freeShippingThreshold > 0 && o.subtotal < freeShippingThreshold && <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          {zh ? `运费 ${brl(o.freight)} 是大头：商品满 R$${formatFreeShippingThreshold(freeShippingThreshold)} 免邮，凑单更划算。`
              : `Frete de ${brl(o.freight)}: grátis em compras acima de R$ ${formatFreeShippingThreshold(freeShippingThreshold)}.`}</p>}
      </section>
      <section className="border rounded-2xl p-5 text-sm space-y-1">
        <h2 className="font-black">{zh ? "收货地址" : "Entrega"}</h2>
        <div className="font-bold">{o.customerName}</div>
        <div>{a.street}, {a.number}{a.complement ? ` - ${a.complement}` : ""}</div>
        <div>{a.district} · {a.city}/{a.uf} · CEP {a.cep}</div>
        <div className="text-gray-500">{o.customerEmail}{o.customerPhone ? ` · ${o.customerPhone}` : ""}</div>
        {o.trackingCode && <div>{zh ? "物流" : "Rastreio"}: {o.carrier} {o.trackingCode}
          {o.trackingUrl && <> · <a className="text-brand font-bold" href={o.trackingUrl} target="_blank">{zh ? "跟踪 ↗" : "Rastrear ↗"}</a></>}</div>}
      </section>
      {unpaid && <section className="border-2 border-brand rounded-2xl p-5 space-y-3">
        <h2 className="font-black">{o.expired ? (zh ? `订单已超时，重新付款 ${brl(o.total)}` : `Pedido expirado, pagar novamente ${brl(o.total)}`) : (zh ? `继续付款 ${brl(o.total)}` : `Pagar ${brl(o.total)}`)}</h2>
        {[["pix", "Pix"], ["card", zh ? "信用卡分期" : "Cartão de crédito"], ["boleto", "Boleto"]].map(([v, label]) => (
          <label key={v} className={`flex items-center gap-3 border rounded-xl p-3 cursor-pointer ${method === v ? "border-brand bg-cream" : ""}`}>
            <input type="radio" checked={method === v} onChange={() => setMethod(v)} /><span className="font-semibold">{label}</span></label>))}
        {method === "card" && <CardBrick amount={o.total} zh={zh} onToken={setCard} />}
        {err && <p className="text-red-600 text-sm">{err}</p>}
        {pay?.qrCode && <div className="text-center border rounded-2xl p-4">
          <p className="font-bold mb-2">Pix — {zh ? "扫码或复制付款" : "escaneie ou copie"}</p>
          {pay.qrCodeBase64 && <img src={`data:image/png;base64,${pay.qrCodeBase64}`} alt="QR Pix" className="w-52 h-52 mx-auto" />}
          <textarea readOnly value={pay.qrCode} rows={3} className="w-full border rounded-xl p-3 text-xs mt-2" />
          <button onClick={() => navigator.clipboard?.writeText(pay.qrCode)} className="mt-2 bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">{zh ? "复制 Pix 码" : "Copiar código Pix"}</button></div>}
        {pay?.ticketUrl && <a href={pay.ticketUrl} target="_blank" className="inline-block bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "打开 boleto" : "Abrir boleto"}</a>}
        {pay?.demo && <p className="text-amber-700 text-sm">{pay.message}</p>}
        <button disabled={busy} onClick={repay} className="w-full bg-brand text-white font-black py-4 rounded-full disabled:opacity-50">
          {busy ? "..." : (zh ? "立即付款" : "Pagar agora")}</button>
      </section>}
      {msg && <p className="text-sm font-bold text-brand bg-cream rounded-xl px-4 py-3">{msg}</p>}
      {(o.trackingCode || ["shipped","delivered"].includes(o.status)) && <section className="border rounded-2xl p-5 space-y-3">
        <h2 className="font-black">{zh ? "物流跟踪" : "Rastreio da entrega"}</h2>
        {o.trackingCode && <p className="text-sm">{CARRIER_LABEL[o.carrier||"correios"]||o.carrier} · {zh?"单号":"Código"}: <b>{o.trackingCode}</b>
          {o.trackingUrl && <> · <a className="text-brand font-bold" href={o.trackingUrl} target="_blank" rel="noreferrer">{zh?"在物流商官网跟踪 ↗":"Rastrear na transportadora ↗"}</a></>}</p>}
        <div className="flex items-center text-[11px] font-bold text-center">
          {[[zh?"已付款":"Pago",true],[zh?"已发货":"Enviado",["shipped","delivered"].includes(o.status)],
            [zh?"运输中":"Em trânsito",o.status==="shipped"||o.status==="delivered"],
            [zh?"已签收":"Entregue",o.status==="delivered"]].map(([label,done]:any,k:number)=>(
            <div key={k} className="flex-1 flex flex-col items-center gap-1">
              <span className={`w-4 h-4 rounded-full border-2 ${done?"bg-brand border-brand":"border-gray-300 bg-white"}`} />
              <span className={done?"text-brand":"text-gray-400"}>{label}</span></div>))}
        </div>
        {o.deliveredAt && <p className="text-sm text-green-700 font-bold">✅ {zh?`已签收 ${new Date(o.deliveredAt).toLocaleString("zh-CN")}`:`Entregue em ${new Date(o.deliveredAt).toLocaleString("pt-BR")}`}</p>}
        <TrackingTimeline events={o.trackingEvents||[]} zh={zh} />
      </section>}
      {o.canCancel && <section className="border rounded-2xl p-5 space-y-2">
        <h2 className="font-black">{zh?"信息填错了？":"Errou alguma informação?"}</h2>
        <p className="text-sm text-gray-500">{o.status==="paid"
          ? (zh?"订单未发货可取消，全额退款原路退回（商家审核后到账，进度在下方查看）。":"Pedido não enviado pode ser cancelado com reembolso integral após aprovação.")
          : (zh?"未付款订单可直接取消，取消后重新下单即可。":"Pedido não pago pode ser cancelado e refeito.")}</p>
        <button onClick={cancelOrder} className="border border-red-300 text-red-600 font-bold px-5 py-2.5 rounded-full text-sm">
          {zh?"取消订单":"Cancelar pedido"}</button>
      </section>}
      {(o.canReturn || (o.returns||[]).length>0) && <section className="border-2 border-red-200 rounded-2xl p-5 space-y-3">
        <h2 className="font-black">↩️ {zh?"退货退款":"Devolução e reembolso"}</h2>
        <p className="text-xs text-gray-500">{zh?CDC_COPY.zh:CDC_COPY.pt}</p>
        {o.returnDeadline && (()=>{ const left=Math.ceil((new Date(o.returnDeadline).getTime()-Date.now())/864e5);
          return <p className={`text-xs font-bold ${left>=0?"text-green-700":"text-red-600"}`}>
            {zh?`7天无理由退货截止 ${new Date(o.returnDeadline).toLocaleDateString("zh-CN")}${left>=0?`（还剩 ${left} 天）`:"（已过期，质量问题90天内仍可申请）"}`
                :`Prazo de arrependimento até ${new Date(o.returnDeadline).toLocaleDateString("pt-BR")}${left>=0?` (${left} dias)`:" (encerrado; defeito: 90 dias)"}`}</p>; })()}
        {(o.returns||[]).map((r:any)=>{ const refundOnly = r.returnType==="refund_only";
          const steps = refundOnly ? RET_STEPS_REFUND_ONLY : RET_STEPS;
          const stepIdx = steps.findIndex(st=>st[2].includes(r.status));
          return <div key={r.code} className="border rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between flex-wrap gap-2"><b>{r.code}</b>
            <span className="text-xs font-bold bg-red-50 text-red-600 rounded-full px-3 py-1">{zh?r.statusZh:r.statusPt}</span></div>
          <div>{zh?r.typeZh:r.typePt} · {zh?r.reasonZh:r.reasonPt} · {zh?"退款":"Reembolso"} <b>{brl(r.refundAmount)}</b> → {zh?r.refundDestZh:r.refundDestPt}</div>
          {r.items?.length>0 && <div className="text-gray-500">{r.items.map((i:any)=>`${i.qty}x ${i.name}`).join(" · ")}</div>}
          {r.status==="rejected" && <p className="text-red-600">{zh?"驳回原因":"Motivo"}: {r.rejectReason||"-"}</p>}
          {r.status!=="rejected" && r.status!=="cancelled" && <div className="flex items-center text-[11px] font-bold text-center pt-1">
            {steps.map((st,k)=>(<div key={k} className="flex-1 flex flex-col items-center gap-1">
              <span className={`w-4 h-4 rounded-full border-2 ${k<=stepIdx?"bg-red-500 border-red-500":"border-gray-300 bg-white"}`} />
              <span className={k<=stepIdx?"text-red-600":"text-gray-400"}>{zh?st[0]:st[1]}</span></div>))}
          </div>}
          {!refundOnly && r.reverseCode && <p>{zh?"寄回码":"Código de postagem"}: <b>{r.reverseCode}</b>{r.reverseCarrier?` (${r.reverseCarrier})`:""}
            {r.reverseLabelUrl && <> · <a className="text-brand font-bold" href={r.reverseLabelUrl} target="_blank" rel="noreferrer">{zh?"打印寄回面单 ↗":"Etiqueta ↗"}</a></>}</p>}
          {!refundOnly && r.trackingCode && <p>{zh?"寄回单号":"Rastreio da devolução"}: <b>{r.trackingCode}</b>
            {["returning"].includes(r.status) && <span className="text-gray-500"> · {zh?"商家收到后会更新状态":"atualizaremos ao receber"}</span>}
            {["received","qc_passed","qc_failed","refunded"].includes(r.status) && <span className="text-green-700 font-bold"> · ✅ {zh?"商家已收到":"Recebido pela loja"}</span>}</p>}
          {!refundOnly && r.qcNote && <p className="text-gray-500">{zh?"质检备注":"Inspeção"}: {r.qcNote}</p>}
          {r.status==="refunded" && <p className="text-green-700 font-bold">✅ {zh?`退款已完成 ${brl(r.refundAmount)}`:`Reembolso concluído ${brl(r.refundAmount)}`}{r.refundedAt?` · ${new Date(r.refundedAt).toLocaleDateString(zh?"zh-CN":"pt-BR")}`:""}</p>}
          {!refundOnly && ["approved","returning"].includes(r.status) && <div className="flex gap-2">
            <input value={retTrack} onChange={e=>setRetTrack(e.target.value)} placeholder={zh?"填写寄回快递单号":"Código de rastreio da devolução"} className="border rounded-full px-3 py-2 flex-1 min-w-0" />
            <button className="bg-brand text-white font-bold px-4 rounded-full" onClick={()=>retTrack.trim()&&retAction({action:"return.tracking",code:r.code,email:o.customerEmail,trackingCode:retTrack.trim()})}>
              {zh?"登记寄回":"Enviar"}</button></div>}
          {["requested","approved"].includes(r.status) && <button className="text-gray-500 underline text-xs"
            onClick={()=>confirm(zh?"撤销退货申请？":"Cancelar solicitação?")&&retAction({action:"return.cancel",code:r.code,email:o.customerEmail})}>
            {zh?"撤销申请":"Cancelar solicitação"}</button>}
        </div>; })}
        {o.canReturn && !(o.returns||[]).some((r:any)=>!["rejected","refunded","cancelled"].includes(r.status)) && <>
          {!showRet && <button onClick={()=>setShowRet(true)} className="w-full bg-red-500 text-white font-black py-3.5 rounded-full">
            {zh?"申请退货退款":"Solicitar devolução / reembolso"}</button>}
          {showRet && <div className="space-y-3">
            <div className="space-y-2">{o.items.map((i:any)=>(
              <div key={i.id} className="flex justify-between items-center text-sm border rounded-xl px-3 py-2">
                <span>{i.name}{i.variantName?` (${i.variantName})`:""} · {brl(i.unitPrice)}</span>
                <span className="flex items-center gap-2">
                  <button className="w-7 h-7 border rounded-full font-bold" onClick={()=>setQtys({...qtys,[i.id]:Math.max(0,(qtys[i.id]??i.qty)-1)})}>−</button>
                  <b className="w-5 text-center">{qtys[i.id]??i.qty}</b>
                  <button className="w-7 h-7 border rounded-full font-bold" onClick={()=>setQtys({...qtys,[i.id]:Math.min(i.qty,(qtys[i.id]??i.qty)+1)})}>+</button>
                </span></div>))}
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              <select value={reasonCode} onChange={e=>setReasonCode(e.target.value)} className="border rounded-full px-3 py-2.5 w-full bg-white">
                {RETURN_REASONS.map(r=><option key={r.code} value={r.code}>{zh?r.zh:r.pt}</option>)}</select>
              <select value={returnType} onChange={e=>setReturnType(e.target.value)} className="border rounded-full px-3 py-2.5 w-full bg-white">
                {RETURN_TYPES.map(t=><option key={t.code} value={t.code}>{zh?t.zh:t.pt}</option>)}</select>
            </div>
            <input value={reason} onChange={e=>setReason(e.target.value)} placeholder={zh?"补充说明（选填）":"Detalhes (opcional)"} className="border rounded-full px-3 py-2.5 w-full" />
            <div className="flex gap-2 flex-wrap">
              {[["original",zh?"原路退款":"Reembolso original"],["wallet",zh?"退到钱包":"Crédito na carteira"]].map(([v,label])=>(
                <button key={v} onClick={()=>setRefundMethod(v)} className={`px-3 py-1.5 rounded-full border text-sm ${refundMethod===v?"border-brand bg-cream text-brand font-bold":""}`}>{label}</button>))}
            </div>
            <p className="text-xs text-gray-400">{returnType==="refund_only"
              ? (zh?"仅退款：审核通过后直接退款，无需寄回。":"Só reembolso: sem precisar devolver.")
              : (zh?"退货退款：审核通过后按寄回码寄回并登记单号，寄回运费商家承担，商家收到质检后退款。":"Após aprovação, envie com o código de postagem e informe o rastreio; reembolso após inspeção.")}</p>
            <button onClick={applyReturn} className="w-full bg-red-500 text-white font-black py-3.5 rounded-full">{zh?"提交退货申请":"Enviar solicitação"}</button>
          </div>}
        </>}
      </section>}
    </div>);
}

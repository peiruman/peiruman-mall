"use client";
// 订单查询与管理（商家全功能 / 代理只读）：发货流水线阶段标签 待开票→已开票→待发货→已发货→已签收，
// 每阶段批量开票/批量打单(100x150mm)/批量发货，状态机不能跳步；搜索筛选、详情、轨迹时间线
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
import { brl, parseJson } from "@/lib/utils";
import { stageOf, STAGE_LABELS, STAGE_TABS } from "@/lib/pipeline";
import { csvCell } from "@/lib/csv";
import { RefundConfirmModal, RefundDetails, RefundStatusBadge, refundDestinationText, refundStateOf } from "@/components/RefundPanel";

const CARRIERS = [["correios", "Correios 巴西邮政"], ["loggi", "Loggi"], ["jadlog", "Jadlog"], ["total", "Total Express"], ["azul", "Azul Cargo"], ["kangu", "Kangu"], ["outra", "其他物流"]];
const input = "border rounded-xl px-3 py-2 text-sm";

export default function OrderManager({ orders, zh = true, readOnly = false, initial = {}, skipInvoice = false, canDelete = false }: any) {
  const router = useRouter();
  const [q, setQ] = useState(initial.q || "");
  const [stage, setStage] = useState(initial.stage || "");
  const [legacyStatus, setLegacyStatus] = useState(initial.stage ? "" : initial.status || "");
  const [from, setFrom] = useState(initial.from || ""); const [to, setTo] = useState(initial.to || "");
  const [source, setSource] = useState(initial.source || "");
  const [payStatus, setPayStatus] = useState(initial.payStatus || "");
  const [payMethod, setPayMethod] = useState(initial.payMethod || "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulkCarrier, setBulkCarrier] = useState("correios");
  const [bulkText, setBulkText] = useState(""); const [bulkMsg, setBulkMsg] = useState("");
  const toggleSel = (id: string) => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const stageMap = useMemo(() => {
    const m: Record<string, string> = {};
    orders.forEach((o: any) => { m[o.id] = stageOf(o, skipInvoice); });
    return m;
  }, [orders, skipInvoice]);
  const list = useMemo(() => orders.filter((o: any) => {
    if (stage === "trash" ? !o.deletedAt : o.deletedAt) return false; // 回收站只看已删，其余阶段不显示已删
    const hay = `${o.code} ${o.customerName} ${o.customerEmail || ""} ${o.customerPhone || ""} ${o.trackingCode || ""} ${o.agentSlug || ""}`.toLowerCase();
    if (q && !hay.includes(q.toLowerCase())) return false;
    if (legacyStatus && o.status !== legacyStatus) return false;
    if (stage === "returns" && !(o.returns || []).length) return false;
    if (stage && stage !== "returns" && stageMap[o.id] !== stage) return false;
    if (source === "self" && o.agentSlug) return false;
    if (source === "agent" && !o.agentSlug) return false;
    if (payStatus && o.paymentStatus !== payStatus) return false;
    if (payMethod && o.paymentMethod !== payMethod) return false;
    const d = new Date(o.createdAt).toISOString().slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }), [orders, q, stage, legacyStatus, from, to, source, payStatus, payMethod, stageMap]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { returns: 0 };
    orders.forEach((o: any) => {
      if (o.deletedAt) { c.trash = (c.trash || 0) + 1; return; }
      const s = stageMap[o.id]; c[s] = (c[s] || 0) + 1;
      if ((o.returns || []).length) c.returns++;
    });
    return c;
  }, [orders, stageMap]);
  const selOrders = orders.filter((o: any) => sel.has(o.id));
  const selInStage = (s: string) => selOrders.filter((o: any) => stageMap[o.id] === s);
  const bulkInvoice = async () => {
    const ids = selInStage("pending_invoice").map((o: any) => o.id);
    if (!ids.length) { setBulkMsg(zh ? "所选订单不在「待开票」阶段" : "Nenhum pedido aguardando NF-e"); return; }
    const d = await callApi("/api/admin", { action: "order.bulkInvoice", ids });
    if (d.ok) { setBulkMsg(zh ? `批量开票成功 ${d.done} 单，已自动进入「已开票」${d.failed.length ? `，失败 ${d.failed.length}` : ""}` : `${d.done} NF-e emitidas`); setSel(new Set()); router.refresh(); }
  };
  const bulkPrint = async () => {
    const ids = selOrders.filter((o: any) => ["invoiced", "to_ship"].includes(stageMap[o.id])).map((o: any) => o.id);
    if (!ids.length) { setBulkMsg(zh ? "所选订单未开票，不能打印面单（请先开票）" : "Emita a NF-e antes de imprimir"); return; }
    const w = window.open("", "_blank");
    const d = await callApi("/api/admin", { action: "order.bulkPrintLabel", ids });
    if (d.ok && d.labelUrl) {
      setBulkMsg(zh ? `面单已生成 ${d.done} 张（100×150mm），订单已进入「待发货」，请选物流商填单号发货` : `${d.done} etiquetas geradas`);
      if (w) w.location.href = d.labelUrl; else window.open(d.labelUrl, "_blank");
      setSel(new Set()); router.refresh();
    } else if (w) w.close();
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap text-sm items-center">
        {[...STAGE_TABS.slice(0, 1), ["pending_payment", "待付款", "Aguardando pagamento"], ...STAGE_TABS.slice(1),
          ["cancelled", "已取消", "Cancelados"], ["refunded", "已退款", "Reembolsados"], ...(canDelete ? [["trash", "🗑️ 回收站", "Lixeira"]] : [])].map(([v, z, p]: any) => (
          <button key={v || "all"} onClick={() => { setStage(v); setLegacyStatus(""); setSel(new Set()); }}
            className={`px-3 py-1.5 rounded-full border ${stage === v && !legacyStatus ? "bg-brand text-white font-bold" : "bg-white"}`}>
            {zh ? z : p} {v ? counts[v] || 0 : orders.filter((o: any) => !o.deletedAt).length}</button>))}
        {!readOnly && <label className="ml-auto flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
          <input type="checkbox" checked={skipInvoice} className="w-4 h-4" onChange={async e => {
            const d = await callApi("/api/admin", { action: "order.pipeline.skipInvoice", enabled: e.target.checked });
            if (d.ok) router.refresh();
          }} />
          {zh ? "跳过开票（已付款直接打单）" : "Pular NF-e (imprimir direto)"}
        </label>}
      </div>
      {!readOnly && <div className="flex gap-2 flex-wrap items-center text-sm border border-brand/30 bg-brand/5 rounded-2xl px-4 py-3">
        <b>🚚 {zh ? "发货流水线" : "Fluxo de envio"}:</b>
        <span className={stage === "pending_invoice" ? "font-black text-brand" : "text-gray-500"}>① {zh ? "待开票" : "NF-e"} {counts.pending_invoice || 0}</span><span className="text-gray-300">→</span>
        <span className={stage === "invoiced" ? "font-black text-brand" : "text-gray-500"}>② {zh ? "已开票·打单" : "Etiqueta"} {counts.invoiced || 0}</span><span className="text-gray-300">→</span>
        <span className={stage === "to_ship" ? "font-black text-brand" : "text-gray-500"}>③ {zh ? "待发货" : "Enviar"} {counts.to_ship || 0}</span><span className="text-gray-300">→</span>
        <span className={stage === "shipped" ? "font-black text-brand" : "text-gray-500"}>④ {zh ? "已发货" : "Enviado"} {counts.shipped || 0}</span>
        <span className="ml-auto flex gap-2 flex-wrap">
          <button disabled={!selInStage("pending_invoice").length} onClick={bulkInvoice}
            className="bg-brand text-white rounded-full px-4 py-1.5 font-bold disabled:opacity-40">🧾 {zh ? `批量开票 (${selInStage("pending_invoice").length})` : "Emitir NF-e"}</button>
          <button disabled={!selOrders.some((o: any) => ["invoiced", "to_ship"].includes(stageMap[o.id]))} onClick={bulkPrint}
            className="bg-brand text-white rounded-full px-4 py-1.5 font-bold disabled:opacity-40">🖨️ {zh ? "批量打印面单 100×150" : "Imprimir etiquetas"}</button>
        </span>
      </div>}
      <div className="grid sm:grid-cols-4 gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={zh ? "搜索单号/客户/邮箱/手机/物流单号" : "Buscar pedido, cliente, e-mail, rastreio"} className={`${input} sm:col-span-2`} />
        <label className="text-xs text-gray-500">{zh ? "开始日期" : "De"}<input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${input} w-full`} /></label>
        <label className="text-xs text-gray-500">{zh ? "结束日期" : "Até"}<input type="date" value={to} onChange={e => setTo(e.target.value)} className={`${input} w-full`} /></label>
      </div>
      <div className="flex gap-2 flex-wrap text-sm items-center">
        {!readOnly && <label className="text-xs text-gray-500">{zh ? "订单来源" : "Origem"}
          <select value={source} onChange={e => setSource(e.target.value)} className={`${input} ml-1 bg-white`}>
            <option value="">{zh ? "全部（自营+代理）" : "Todos"}</option>
            <option value="self">{zh ? "自营" : "Loja oficial"}</option>
            <option value="agent">{zh ? "代理代发" : "Revendedor"}</option>
          </select></label>}
        <label className="text-xs text-gray-500">{zh ? "支付状态" : "Pagamento"}
          <select value={payStatus} onChange={e => setPayStatus(e.target.value)} className={`${input} ml-1 bg-white`}>
            <option value="">{zh ? "全部" : "Todos"}</option>
            <option value="pending">{zh ? "待支付" : "Pendente"}</option>
            <option value="paid">{zh ? "已支付" : "Pago"}</option>
            <option value="failed">{zh ? "支付失败" : "Falhou"}</option>
            <option value="expired">{zh ? "已过期" : "Expirado"}</option>
            <option value="refunded">{zh ? "已退款" : "Reembolsado"}</option>
          </select></label>
        <label className="text-xs text-gray-500">{zh ? "支付方式" : "Método"}
          <select value={payMethod} onChange={e => setPayMethod(e.target.value)} className={`${input} ml-1 bg-white`}>
            <option value="">{zh ? "全部" : "Todos"}</option>
            <option value="pix">Pix</option>
            <option value="card">{zh ? "信用卡" : "Cartão"}</option>
            <option value="boleto">Boleto</option>
          </select></label>
        {(source || payStatus || payMethod || q || from || to) &&
          <button className="border rounded-full px-3 py-1.5 font-bold bg-white" onClick={() => { setSource(""); setPayStatus(""); setPayMethod(""); setQ(""); setFrom(""); setTo(""); }}>
            {zh ? "清除筛选" : "Limpar filtros"}</button>}
        <span className="text-gray-400 text-xs">{zh ? `筛选后 ${list.length} 单` : `${list.length} pedidos`}</span>
      </div>
      {!readOnly && <div className="border rounded-2xl bg-cream p-4 space-y-3 text-sm">
        <div className="flex flex-wrap gap-2 items-center">
          <b>{zh ? "批量操作" : "Ações em lote"}</b><span className="text-gray-500">{zh ? `已选 ${sel.size} / 筛选后 ${list.length}` : `${sel.size} selecionados`}</span>
          <button className="border rounded-full px-3 py-1.5 font-bold bg-white" onClick={() => setSel(new Set(list.map((o: any) => o.id)))}>{zh ? "筛选后全选" : "Selecionar filtrados"}</button>
          <button className="border rounded-full px-3 py-1.5 font-bold bg-white" onClick={() => setSel(new Set(orders.map((o: any) => o.id)))}>{zh ? "全选全部" : "Todos"}</button>
          <button className="border rounded-full px-3 py-1.5 font-bold bg-white" onClick={() => setSel(new Set(list.filter((o: any) => !sel.has(o.id)).map((o: any) => o.id)))}>{zh ? "反选" : "Inverter"}</button>
          <button className="border rounded-full px-3 py-1.5 bg-white" onClick={() => setSel(new Set())}>{zh ? "清空" : "Limpar"}</button>
          <button disabled={!sel.size} className="bg-brand text-white rounded-full px-4 py-1.5 font-bold disabled:opacity-50" onClick={async () => {
            if (!confirm(zh ? `批量确认所选 ${sel.size} 单已收款？确认后订单变为已付款，请先核对实际到账。` : `Confirmar pagamento de ${sel.size} pedidos?`)) return;
            const d = await callApi("/api/admin", { action: "order.bulkConfirmPaid", ids: [...sel] });
            if (d.ok) { setBulkMsg(zh ? `批量确认收款成功 ${d.done}，失败 ${d.failed.length}` : `${d.done} confirmados`); router.refresh(); } }}>{zh ? "批量确认收款" : "Confirmar pagamentos"}</button>
          <button disabled={!sel.size} className="border border-red-300 text-red-600 rounded-full px-4 py-1.5 font-bold bg-white disabled:opacity-50" onClick={async () => {
            if (!confirm(zh ? "批量取消所选未付款订单？" : "Cancelar selecionados?")) return;
            const d = await callApi("/api/admin", { action: "order.bulkCancel", ids: [...sel] });
            if (d.ok) { setBulkMsg(zh ? `批量取消成功 ${d.done}，失败 ${d.failed.length}` : `${d.done} cancelados`); router.refresh(); } }}>{zh ? "批量取消" : "Cancelar"}</button>
          {canDelete && stage !== "trash" && <button disabled={!sel.size} className="border border-red-600 text-red-700 rounded-full px-4 py-1.5 font-bold bg-red-50 disabled:opacity-50" onClick={async () => {
            if (!confirm(zh ? `删除所选 ${sel.size} 个订单到回收站？\n已付款/已开票订单会被拦截；删除后可在「回收站」恢复。` : `Excluir ${sel.size} pedidos para a lixeira?`)) return;
            const d = await callApi("/api/admin", { action: "order.bulkDelete", ids: [...sel], reason: "后台批量删除" });
            if (d.ok) { setBulkMsg(zh ? `已删除 ${d.done} 单到回收站${d.failed.length ? `，${d.failed.length} 单被拦截：${d.failed.map((f: any) => f.error).join("；")}` : ""}` : `${d.done} excluídos`); setSel(new Set()); router.refresh(); }
            else setBulkMsg(d.error || "删除失败"); }}>{zh ? "🗑️ 批量删除" : "Excluir"}</button>}
          <button disabled={!sel.size} className="border rounded-full px-4 py-1.5 font-bold bg-white disabled:opacity-50" onClick={() => {
            const rows = [["code","status","customer","email","phone","agent","total","tracking","carrier","createdAt"],
              ...orders.filter((o: any) => sel.has(o.id)).map((o: any) => [o.code,o.status,o.customerName,o.customerEmail,o.customerPhone||"",o.agentSlug||"",o.total,o.trackingCode||"",o.carrier||"",o.createdAt])];
            const csv = "\uFEFF" + rows.map(r => r.map((c: any) => csvCell(c)).join(",")).join("\r\n");
            const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "pedidos.csv"; a.click();
          }}>{zh ? "批量导出CSV" : "Exportar CSV"}</button>
          <button disabled={!sel.size} className="border rounded-full px-4 py-1.5 font-bold bg-white disabled:opacity-50" onClick={bulkPrint}>
            {zh ? "批量打印面单 100×150" : "Imprimir etiquetas"}</button>
        </div>
        <div className="flex flex-wrap gap-2 items-start">
          <select value={bulkCarrier} onChange={e => setBulkCarrier(e.target.value)} className={input}>
            {CARRIERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <textarea value={bulkText} onChange={e => setBulkText(e.target.value)} rows={3}
            placeholder={zh ? "批量发货单号：每行 订单号,物流单号（CSV/粘贴均可）" : "Uma linha por pedido: CODIGO,RASTREIO"}
            className="border rounded-xl px-3 py-2 flex-1 min-w-[240px] text-sm" />
          <label className="border rounded-full px-3 py-1.5 font-bold bg-white cursor-pointer">{zh ? "导入CSV" : "Importar CSV"}
            <input type="file" accept=".csv,.txt" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) setBulkText(await f.text()); }} /></label>
          <button disabled={!selInStage("to_ship").length} className="border rounded-full px-3 py-1.5 font-bold bg-white disabled:opacity-40"
            onClick={() => setBulkText(selInStage("to_ship").map((o: any) => `${o.code},`).join("\n"))}>
            {zh ? `填入所选待发货 (${selInStage("to_ship").length})` : "Preencher selecionados"}</button>
          <button className="bg-brand text-white rounded-full px-4 py-2 font-bold" onClick={async () => {
            const items = bulkText.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
              const parts = line.split(/[,;\t]/).map(x => x.trim().replace(/^"|"$/g, ""));
              return parts.length >= 2 ? { code: parts[0], trackingCode: parts[1] } : { code: "", trackingCode: parts[0] }; })
              .filter(i => i.code && i.trackingCode && !/code|codigo|订单/i.test(i.code));
            if (!items.length) { setBulkMsg(zh ? "没有可匹配的行，请按 订单号,物流单号 每行一条" : "Nenhuma linha válida"); return; }
            const d = await callApi("/api/admin", { action: "order.bulkShip", carrier: bulkCarrier, items });
            if (d.ok) { setBulkMsg(zh ? `批量发货成功 ${d.done}，失败 ${d.failed.length}${d.failed.length ? "：" + d.failed.map((f: any) => `${f.code}(${f.error})`).join("；") : ""}` : `${d.done} enviados, ${d.failed.length} falhas`); router.refresh(); }
          }}>{zh ? "批量发货" : "Enviar em lote"}</button>
        </div>
        {bulkMsg && <p className="text-green-800 bg-green-50 border border-green-200 rounded-xl px-3 py-2">{bulkMsg}</p>}
      </div>}
      {list.length === 0 && <p className="text-gray-400 text-sm py-8 text-center">{zh ? "没有符合条件的订单" : "Nenhum pedido encontrado."}</p>}
      <div className="pm-b1-list">
        <div className="pm-b1-list-head"><span className="flex-1">{zh ? "订单 / 状态 / 来源" : "Pedido / status / origem"}</span><span>{zh ? "客户 / 日期" : "Cliente / data"}</span><span>{zh ? "金额" : "Total"}</span></div>
      {list.map((o: any) => {
        const addr = parseJson(o.addressJson, {} as any);
        const open = openId === o.id;
        return (
          <div key={o.id} className="border rounded-2xl bg-white text-sm overflow-hidden">
            <button className="w-full text-left p-4 flex flex-wrap gap-2 items-center" onClick={() => setOpenId(open ? null : o.id)}>
              {!readOnly && <input type="checkbox" checked={sel.has(o.id)} onClick={e => e.stopPropagation()} onChange={() => toggleSel(o.id)} className="w-4 h-4" />}
              <b>{o.code}</b>
              {o.deletedAt && <span className="bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full text-xs">🗑️ {zh ? `已删除 ${new Date(o.deletedAt).toLocaleDateString()}` : "Excluído"}{o.deleteReason ? ` · ${o.deleteReason}` : ""}</span>}
              <span className="bg-cream text-brand font-bold px-2 py-0.5 rounded-full text-xs">{STAGE_LABELS[stageMap[o.id] as keyof typeof STAGE_LABELS]?.[zh ? 0 : 1] || o.status}</span>
              {(o.invoices || []).some((i: any) => i.status === "issued") && <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded-full text-xs">🧾 NF-e {(o.invoices.find((i: any) => i.status === "issued") || {}).number || ""}</span>}
              {(o.invoices || []).some((i: any) => ["cancel_failed", "cancel_overdue"].includes(i.status)) &&
                <span className="bg-red-600 text-white font-bold px-2 py-0.5 rounded-full text-xs">⚠️ {zh ? "发票取消失败/超窗" : "NF-e: cancelamento pendente"}</span>}
              {(o.returns || []).length > 0 && <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs">↩️ {zh ? `退货售后 ${o.returns.length}` : "Devolução"}</span>}
              {o.paymentStatus !== "paid" && <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-xs">
                {zh ? ({ pending: "待支付", failed: "支付失败", expired: "支付过期", refunded: "已退款" } as any)[o.paymentStatus] || o.paymentStatus : o.paymentStatus}
                {" · "}{o.paymentMethod}</span>}
              {o.latePaymentStatus === "refund_pending" && <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs font-bold">{zh ? "⚠️ 迟到付款待退款" : "⚠️ Pagamento tardio"}</span>}
              {o.agentSlug ? <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-xs">{zh ? "代发" : "Revendedor"} · {o.agentSlug}</span>
                : <span className="bg-gray-100 px-2 py-0.5 rounded-full text-xs">{zh ? "自营" : "Loja oficial"}</span>}
              <span className="text-gray-500">{o.customerName} · {new Date(o.createdAt).toLocaleDateString()}</span>
              {o.trackingCode && <span className="text-xs text-blue-700">🚚 {o.trackingCode}</span>}
              <span className="ml-auto font-black">{brl(o.total)}</span>
              <span className="text-gray-400">{open ? "▲" : "▼"}</span>
            </button>
            {open && <div className="border-t p-4 space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <div className="font-bold mb-1">{zh ? "商品" : "Itens"}</div>
                  {o.items.map((i: any) => <div key={i.id} className="flex justify-between gap-2">
                    <span>{i.qty}x {i.name}{i.variantName ? ` (${i.variantName})` : ""}{i.skuCode ? ` · ${i.skuCode}` : ""}</span><span>{brl(i.unitPrice * i.qty)}</span></div>)}
                  <div className="border-t mt-2 pt-1 space-y-0.5 text-gray-600">
                    <div className="flex justify-between"><span>{zh ? "小计" : "Subtotal"}</span><span>{brl(o.subtotal)}</span></div>
                    <div className="flex justify-between"><span>{zh ? "运费" : "Frete"}</span><span>{brl(o.freight)}</span></div>
                    <div className="flex justify-between"><span>{zh ? "优惠" : "Desconto"}</span><span>-{brl(o.discount)}</span></div>
                    <div className="flex justify-between font-black text-black"><span>Total</span><span>{brl(o.total)}</span></div>
                  </div>
                </div>
                <div className="text-gray-600 space-y-1">
                  <div className="font-bold text-black">{zh ? "客户与地址" : "Cliente e endereço"}</div>
                  <div>{o.customerName}{o.customerEmail ? ` · ${o.customerEmail}` : ""}{o.customerPhone ? ` · ${o.customerPhone}` : ""}</div>
                  {addr.street && <div>{addr.street}, {addr.number}{addr.complement ? ` ${addr.complement}` : ""} - {addr.district}, {addr.city}/{addr.uf} CEP {addr.cep}</div>}
                  <div>{zh ? "付款" : "Pagamento"}: {o.paymentMethod}{o.installments > 1 ? ` ${o.installments}x` : ""} · {o.paymentStatus}
                    {o.couponCode ? ` · ${zh ? "券" : "Cupom"} ${o.couponCode}` : ""}{o.channel ? ` · ${o.channel}` : ""}</div>
                  {o.document && <div>CPF/CNPJ: {o.document}</div>}
                  {o.trackingCode && <div>🚚 {CARRIERS.find(c => c[0] === o.carrier)?.[1] || o.carrier || "Correios"}: <b>{o.trackingCode}</b>
                    {o.trackingUrl && <> · <a className="text-blue-700 underline" href={o.trackingUrl} target="_blank" rel="noreferrer">{zh ? "跟踪链接 ↗" : "Rastrear ↗"}</a></>}</div>}
                </div>
              </div>
              {(o.paymentStatus === "paid" || o.status === "refunded" || o.refundId) && !readOnly &&
                <OrderRefundPanel order={o} zh={zh} onDone={() => router.refresh()} />}
              <InvoiceStatus order={o} zh={zh} readOnly={readOnly} onDone={() => router.refresh()} />
              <TrackingTimeline events={o.trackingEvents || []} zh={zh} />
              {!readOnly && (o.returns || []).length > 0 &&
                <a href="/admin/devolucoes" className="inline-block bg-red-50 border border-red-200 text-red-700 font-bold rounded-full px-4 py-1.5">
                  ↩️ {zh ? `查看售后单（${o.returns.length}）：${o.returns.map((r: any) => r.status).join("、")} → 去退货售后处理` : "Ver devoluções"}</a>}
              {canDelete && !o.deletedAt && <div className="border-t pt-3">
                <button className="border border-red-600 text-red-700 bg-red-50 rounded-full px-4 py-2 font-bold" onClick={async () => {
                  if (!confirm(zh ? `删除订单 ${o.code} 到回收站？\n已付款/已开票会被拦截；删除后可在「回收站」恢复。` : `Excluir o pedido ${o.code}?`)) return;
                  const d = await callApi("/api/admin", { action: "order.delete", id: o.id, reason: "后台删除" });
                  if (d.ok) router.refresh(); else alert(d.error || "删除失败");
                }}>🗑️ {zh ? "删除此订单" : "Excluir pedido"}</button>
                <span className="ml-2 text-xs text-gray-500">{zh ? "测试/无效订单用；已付款请先退款" : "Pedidos de teste; pagos devem ser reembolsados antes"}</span>
              </div>}
              {canDelete && o.deletedAt && <div className="border-t pt-3">
                <button className="bg-green-600 text-white rounded-full px-4 py-2 font-bold" onClick={async () => {
                  const d = await callApi("/api/admin", { action: "order.restore", id: o.id });
                  if (d.ok) router.refresh(); else alert(d.error || "恢复失败");
                }}>♻️ {zh ? "恢复此订单" : "Restaurar pedido"}</button>
              </div>}
              {!readOnly && !o.deletedAt && <OrderOps order={o} zh={zh} stage={stageMap[o.id]} onDone={() => router.refresh()} />}
            </div>}
          </div>);
      })}
      </div>
    </div>
  );
}

const INVOICE_LABELS: Record<string, [string, string, string]> = {
  issued: ["已开票", "NF-e emitida", "bg-green-100 text-green-800"],
  pending: ["开票处理中", "NF-e em processamento", "bg-amber-100 text-amber-800"],
  cancelled: ["已取消", "NF-e cancelada", "bg-gray-200 text-gray-600"],
  cancel_failed: ["取消失败", "Falha ao cancelar NF-e", "bg-red-600 text-white"],
  cancel_overdue: ["超24h窗口·待退货发票/人工", "Fora do prazo de cancelamento", "bg-red-600 text-white"],
  failed: ["开票失败", "Falha na emissão", "bg-red-100 text-red-700"],
  corrected: ["已更正", "NF-e corrigida", "bg-blue-100 text-blue-800"],
};
function InvoiceStatus({ order, zh, readOnly, onDone }: any) {
  const [msg, setMsg] = useState("");
  const invoices = order.invoices || [];
  if (!invoices.length)
    return <div className="border rounded-xl px-3 py-2 text-gray-500">🧾 {zh ? "发票状态：未开票（退款无需取消发票）" : "NF-e: não emitida"}</div>;
  return (
    <div className="space-y-2">
      {invoices.map((i: any) => {
        const [z, pt, cls] = INVOICE_LABELS[i.status] || [i.status, i.status, "bg-gray-100"];
        const bad = ["cancel_failed", "cancel_overdue"].includes(i.status);
        return (
          <div key={i.id} className={`border rounded-xl px-3 py-2 flex flex-wrap gap-2 items-center ${bad ? "border-red-400 bg-red-50 text-red-800" : ""}`}>
            <span>🧾 {zh ? "发票状态" : "NF-e"}：</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${cls}`}>{zh ? z : pt}</span>
            {i.number && <span>NF-e {i.number}{i.demo ? (zh ? "（演示）" : " (demonstração)") : ""}</span>}
            {i.issuedAt && <span className="text-xs text-gray-500">{zh ? "开票" : "Emitida"} {new Date(i.issuedAt).toLocaleString()}</span>}
            {i.cancelledAt && <span className="text-xs text-gray-500">{zh ? "取消" : "Cancelada"} {new Date(i.cancelledAt).toLocaleString()}</span>}
            {bad && i.correctionNote && <span className="w-full text-xs">{String(i.correctionNote).replace(/^Focus ref: \S+ · /, "")}</span>}
            {!readOnly && bad && <button className="bg-red-600 text-white rounded-full px-4 py-1.5 font-bold" onClick={async () => {
              const d = await callApi("/api/admin", { action: "invoice.cancel", id: i.id });
              if (d.ok) { setMsg(zh ? "发票已取消" : "NF-e cancelada"); onDone(); }
              else setMsg(d.error || (zh ? "取消失败，请开退货发票/联系会计" : "Falha ao cancelar"));
            }}>{zh ? "重试取消发票" : "Tentar cancelar novamente"}</button>}
          </div>);
      })}
      {msg && <p className="text-xs bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{msg}</p>}
    </div>
  );
}

export function TrackingTimeline({ events, zh }: any) {
  if (!events.length) return <p className="text-xs text-gray-400">🚚 {zh ? "暂无物流轨迹（发货后自动生成，Correios 配置后实时同步）" : "Sem rastreio ainda."}</p>;
  return (
    <div>
      <div className="font-bold mb-2">🚚 {zh ? "物流轨迹" : "Rastreio"}</div>
      <ol className="relative border-l-2 border-cream ml-2 space-y-3">
        {events.map((e: any) => (
          <li key={e.id} className="pl-4 relative">
            <span className="absolute -left-[7px] top-1 w-3 h-3 rounded-full bg-brand" />
            <div className="font-semibold">{zh ? e.titleZh || e.titlePt : e.titlePt}
              {e.source === "demo" && <span className="ml-2 text-[10px] bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">{zh ? "演示轨迹" : "demonstração"}</span>}
              {e.source === "correios" && <span className="ml-2 text-[10px] bg-green-100 text-green-800 rounded-full px-2 py-0.5">Correios API</span>}</div>
            <div className="text-xs text-gray-400">{new Date(e.eventAt).toLocaleString()}{e.location ? ` · ${e.location}` : ""}</div>
          </li>))}
      </ol>
    </div>
  );
}

function OrderRefundPanel({ order, zh, onDone }: any) {
  const [show, setShow] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [msg, setMsg] = useState("");
  const state = refundStateOf({ refundId: order.refundId, status: order.refundStatus, markedRefunded: order.status === "refunded" });
  const amount = order.refundAmount != null ? order.refundAmount : order.total;
  const fakeMarked = order.status === "refunded" && order.total > 0 && !order.refundId;
  const canRefund = order.total > 0 && state !== "done" &&
    ((order.paymentStatus === "paid" && !["refunded", "cancelled"].includes(order.status)) || fakeMarked);
  const invoices = order.invoices || [];
  const invoiceNote = invoices.some((i: any) => i.status === "issued")
    ? (zh ? "已开的发票会自动取消" : "A nota fiscal será cancelada automaticamente")
    : invoices.some((i: any) => i.status === "cancelled")
      ? (zh ? "发票已取消" : "Nota fiscal já cancelada")
      : (zh ? "这单没开发票，不用管" : "Sem nota fiscal nesta compra");
  const doRefund = async () => {
    setBusy(true); setError("");
    try {
      const d = await callApi("/api/admin", { action: "order.update", id: order.id, status: "refunded" });
      if (d.ok) { setShow(false); setMsg(zh ? "✅ 已退款到账，钱已退回客户。" : "✅ Reembolso concluído."); onDone(); }
      else setError(String(d.error || (zh ? "退款失败" : "Falha no reembolso")).split(/[。；;]/)[0]);
    } catch { setError(zh ? "网络异常，退款没发出去" : "Falha de rede"); }
    finally { setBusy(false); }
  };
  return (
    <div className={`border rounded-2xl px-4 py-3 space-y-2 ${fakeMarked ? "border-red-300 bg-red-50" : "bg-white"}`}>
      <div className="flex flex-wrap gap-2 items-center">
        <span className="font-black">{zh ? "退款" : "Reembolso"}</span>
        <RefundStatusBadge state={busy ? "processing" : state} zh={zh} />
        {state === "done" && <span className="font-bold">{brl(amount)}</span>}
        {canRefund && <button disabled={busy} onClick={() => { setError(""); setShow(true); }}
          className="ml-auto bg-red-600 text-white font-black rounded-full px-6 py-2.5 text-base disabled:opacity-50">
          {busy ? (zh ? "退款中…" : "Reembolsando…") : (zh ? `退款给客户 ${brl(amount)}` : `Reembolsar ${brl(amount)}`)}</button>}
      </div>
      {fakeMarked && state === "none" && <p className="text-sm font-bold text-red-700">
        {zh ? "⚠️ 钱还没退到客户（之前只改了状态）。点上面红色按钮就能真退。" : "⚠️ O dinheiro ainda não foi devolvido. Toque no botão vermelho."}</p>}
      {state === "processing" && <p className="text-sm text-amber-700">{zh ? "银行正在处理，稍等一会儿刷新看看。" : "O banco está processando. Atualize em instantes."}</p>}
      {msg && <p className="text-sm font-bold text-green-700">{msg}</p>}
      <RefundDetails zh={zh} rows={[
        [zh ? "Mercado Pago 退款ID" : "ID do reembolso MP", order.refundId || ""],
        [zh ? "原始状态" : "Status original", order.refundStatus || ""],
        [zh ? "退款时间" : "Data", order.refundedAt ? new Date(order.refundedAt).toLocaleString() : ""],
      ]} />
      {show && <RefundConfirmModal zh={zh} amount={amount} busy={busy} error={error}
        destination={refundDestinationText(order.paymentMethod, zh)} invoiceNote={invoiceNote}
        onCancel={() => setShow(false)} onConfirm={doRefund} />}
    </div>
  );
}

function OrderOps({ order, zh, stage, onDone }: any) {
  const [carrier, setCarrier] = useState(order.carrier || "correios");
  const [tracking, setTracking] = useState(order.trackingCode || "");
  const [evTitle, setEvTitle] = useState(""); const [evLoc, setEvLoc] = useState("");
  const [msg, setMsg] = useState("");
  const update = async (status: string) => {
    const d = await callApi("/api/admin", { action: "order.update", id: order.id, status, carrier, trackingCode: tracking });
    if (d.ok) { if (d.message) setMsg(d.message); onDone(); }
    else setMsg(d.error || (zh ? "操作失败，状态未改" : "Falha, status inalterado"));
  };
  return (
    <div className="border-t pt-3 space-y-3">
      {stage === "pending_invoice" && <div className="flex gap-2 items-center flex-wrap bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
        <span>🧾 {zh ? "流水线下一步：开具发票，开票后自动进入「已开票」" : "Próximo passo: emitir NF-e"}</span>
        <button className="bg-brand text-white rounded-full px-4 py-1.5 font-bold" onClick={async () => {
          const d = await callApi("/api/admin", { action: "order.bulkInvoice", ids: [order.id] });
          if (d.ok && d.done) onDone(); else if (d.ok) alert(d.failed?.[0]?.error || "Erro");
        }}>{zh ? "开具发票" : "Emitir NF-e"}</button></div>}
      {stage === "invoiced" && <div className="flex gap-2 items-center flex-wrap bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
        <span>🖨️ {zh ? "流水线下一步：打印面单（100×150mm），打单后进入「待发货」" : "Próximo passo: imprimir etiqueta"}</span>
        <button className="bg-brand text-white rounded-full px-4 py-1.5 font-bold" onClick={async () => {
          const w = window.open("", "_blank");
          const d = await callApi("/api/admin", { action: "order.bulkPrintLabel", ids: [order.id] });
          if (d.ok && d.labelUrl) { if (w) w.location.href = d.labelUrl; onDone(); } else if (w) w.close();
        }}>{zh ? "打印面单" : "Imprimir etiqueta"}</button></div>}
      {stage === "to_ship" && <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2">
        🚚 {zh ? "面单已打印，提示发货：选物流商、填物流单号，点「发货」自动进入「已发货」" : "Etiqueta impressa: escolha a transportadora e informe o rastreio para enviar."}</div>}
      <div className="flex gap-2 flex-wrap items-center">
        <select value={carrier} onChange={e => setCarrier(e.target.value)} className={input}>
          {CARRIERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input value={tracking} onChange={e => setTracking(e.target.value)} placeholder={zh ? "物流单号（发货必填）" : "Código de rastreio"} className={`${input} flex-1 min-w-[160px]`} />
        {order.status === "created" && <button onClick={() => update("paid")} className="bg-green-600 text-white rounded-full px-4 py-2 font-bold">{zh ? "确认付款" : "Confirmar pagamento"}</button>}
        {stage === "to_ship" &&
          <button onClick={() => update("shipped")} className="bg-brand text-white rounded-full px-4 py-2 font-bold">🚚 {zh ? "发货" : "Enviar"}</button>}
        {order.status === "shipped" && <>
          <button onClick={async () => { const d = await callApi("/api/admin", { action: "order.tracking.sync", id: order.id }); setMsg(d.message || (d.ok ? `✓ ${zh ? "已同步" : "Sincronizado"} ${d.synced ?? 0}` : "")); if (d.ok && !d.demo) onDone(); }}
            className="border rounded-full px-4 py-2 font-bold">{zh ? "同步轨迹" : "Sincronizar rastreio"}</button>
          <button onClick={() => update("delivered")} className="bg-brand text-white rounded-full px-4 py-2 font-bold">{zh ? "已送达" : "Entregue"}</button></>}
        {order.status === "created" &&
          <button onClick={() => confirm(zh ? "确认取消订单？" : "Cancelar pedido?") && update("cancelled")}
            className="border rounded-full px-4 py-2">{zh ? "取消" : "Cancelar"}</button>}
      </div>
      {msg && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{msg}</p>}
      {order.trackingCode && <div className="flex gap-2 flex-wrap">
        <input value={evTitle} onChange={e => setEvTitle(e.target.value)} placeholder={zh ? "手动轨迹：如 到达圣保罗分拨中心" : "Atualização manual do rastreio"} className={`${input} flex-1 min-w-[200px]`} />
        <input value={evLoc} onChange={e => setEvLoc(e.target.value)} placeholder={zh ? "地点（城市/UF）" : "Local"} className={input} />
        <button className="border rounded-full px-4 py-2 font-bold" onClick={async () => {
          const d = await callApi("/api/admin", { action: "order.tracking.add", id: order.id, titlePt: evTitle, titleZh: evTitle, location: evLoc });
          if (d.ok) { setEvTitle(""); setEvLoc(""); onDone(); }
        }}>{zh ? "添加轨迹" : "Adicionar"}</button>
      </div>}
    </div>
  );
}

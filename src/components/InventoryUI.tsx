"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";
import { brl } from "@/lib/utils";
import { reasonLabel, typeLabel } from "@/lib/returns";
import { RefundConfirmModal, RefundDetails, RefundStatusBadge, refundDestinationText, refundStateOf } from "@/components/RefundPanel";
const input = "border rounded-xl px-2 py-1.5 text-sm w-full min-w-0";

// 商家：多规格维度编辑 + SKU 组合表（每行独立价格/库存/条码）
export function VariantEditor({ product }: any) {
  const router = useRouter();
  const dims0 = (() => { try { return JSON.parse(product.specDimsJson || "[]"); } catch { return []; } })();
  const [dims, setDims] = useState<any[]>(dims0.length ? dims0.map((d: any, di: number) => ({
    namePt: d.namePt, nameZh: d.nameZh,
    values: d.values.map((v: any) => v.zh && v.zh !== v.pt ? `${v.pt}=${v.zh}` : v.pt).join(","),
    // 只有第一个规格维度保留实物图，规格2及以后只文字
    images: di === 0 ? Object.fromEntries(d.values.filter((v: any) => v.image).map((v: any) => [v.pt, v.image])) : {} }))
    : [{ namePt: "Embalagem", nameZh: "包装", values: "5 pares=5双装,10 pares=10双装" }]);
  const [prefix, setPrefix] = useState("MEIA01");
  const [rows, setRows] = useState<Record<string, any>>({});
  const generate = async () => {
    const parsed = dims.map((d, di) => ({ d, di })).filter(({ d }) => d.namePt && d.values.trim()).map(({ d, di }) => ({
      namePt: d.namePt, nameZh: d.nameZh || d.namePt,
      values: d.values.split(",").map((s: string) => { const [pt, zh] = s.split("=").map(x => x.trim()); return { pt, zh: zh || pt, ...(di === 0 && d.images?.[pt] ? { image: d.images[pt] } : {}) }; }).filter((v: any) => v.pt) }));
    const d = await callApi("/api/admin", { action: "variant.generate", data: { productId: product.id, dims: parsed, skuPrefix: prefix } });
    if (d.ok) router.refresh();
  };
  const saveRow = async (v: any) => {
    const d = await callApi("/api/admin", { action: "variant.save", data: { id: v.id, ...rows[v.id] } });
    if (d.ok) router.refresh();
  };
  const adjust = async (v: any) => {
    const delta = parseInt(rows[v.id]?.delta || 0); if (!delta) return alert("填写增减数量，如 20 或 -5");
    const d = await callApi("/api/admin", { action: "stock.adjust", productId: product.id, variantId: v.id, delta, note: "后台手工调整" });
    if (d.ok) router.refresh();
  };
  const set = (id: string, k: string, val: any) => setRows({ ...rows, [id]: { ...rows[id], [k]: val } });
  return (
    <div className="border rounded-2xl p-4 bg-cream/50 space-y-3">
      <div className="font-bold text-sm">🧩 多规格 SKU（最多3维，如 包装×颜色；选项格式：葡语=中文，逗号分隔）</div>
      {dims.map((d, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_2fr_auto] gap-2">
          <input className={input} placeholder="维度葡语 Embalagem" value={d.namePt} onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, namePt: e.target.value } : x))} />
          <input className={input} placeholder="维度中文 包装" value={d.nameZh} onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, nameZh: e.target.value } : x))} />
          <input className={input} placeholder="5 pares=5双装,10 pares=10双装" value={d.values} onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, values: e.target.value } : x))} />
          <button type="button" className="text-red-500 text-sm px-1" onClick={() => setDims(dims.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <div className="flex gap-2 flex-wrap items-center">
        {dims.length < 3 && <button type="button" className="border rounded-full px-3 py-1 text-sm bg-white" onClick={() => setDims([...dims, { namePt: "", nameZh: "", values: "" }])}>+ 加维度</button>}
        <label className="text-xs flex items-center gap-1">SKU前缀 <input className="border rounded-full px-2 py-1 w-24 text-sm" value={prefix} onChange={e => setPrefix(e.target.value)} /></label>
        <button type="button" className="bg-brand text-white rounded-full px-4 py-1.5 text-sm font-bold" onClick={generate}>生成/更新 SKU 表</button>
        <span className="text-xs text-gray-400">已有组合保留价格库存；消失的组合自动停用</span>
      </div>
      {(product.variants || []).length > 0 && (
        <div className="overflow-x-auto"><table className="w-full text-xs bg-white rounded-xl">
          <thead><tr className="text-left text-gray-400 border-b">
            <th className="p-2">SKU / 规格</th><th className="p-2">零售价</th><th className="p-2">供货价</th><th className="p-2">限价</th>
            <th className="p-2">库存</th><th className="p-2">预警≤</th><th className="p-2">条码</th><th className="p-2">增减库存</th><th className="p-2">操作</th></tr></thead>
          <tbody>{product.variants.map((v: any) => (
            <tr key={v.id} className={`border-b last:border-0 ${!v.active ? "opacity-40" : ""}`}>
              <td className="p-2 min-w-[140px]"><span className="inline-flex items-center gap-2">{v.imageUrl && <img src={v.imageUrl} alt="" className="w-9 h-9 object-cover rounded-lg border" />}<span><b>{v.skuCode}</b><br />{v.nameZh} · {v.namePt}{!v.active && "（停用）"}</span></span></td>
              <td className="p-2"><input type="number" step="0.01" className="border rounded-lg px-1 py-1 w-20" defaultValue={v.price} onChange={e => set(v.id, "price", e.target.value)} /></td>
              <td className="p-2"><input type="number" step="0.01" className="border rounded-lg px-1 py-1 w-20" defaultValue={v.agentPrice} onChange={e => set(v.id, "agentPrice", e.target.value)} /></td>
              <td className="p-2"><input type="number" step="0.01" className="border rounded-lg px-1 py-1 w-20" defaultValue={v.minSellPrice ?? ""} placeholder="—" onChange={e => set(v.id, "minSellPrice", e.target.value)} /></td>
              <td className={`p-2 font-black ${v.stock <= v.lowStockAt ? "text-red-600" : ""}`}>{v.stock}{v.stock <= v.lowStockAt ? " ⚠️" : ""}</td>
              <td className="p-2"><input type="number" className="border rounded-lg px-1 py-1 w-14" defaultValue={v.lowStockAt} onChange={e => set(v.id, "lowStockAt", e.target.value)} /></td>
              <td className="p-2"><input className="border rounded-lg px-1 py-1 w-24" defaultValue={v.barcode || ""} placeholder="条码" onChange={e => set(v.id, "barcode", e.target.value)} /></td>
              <td className="p-2 whitespace-nowrap"><input type="number" className="border rounded-lg px-1 py-1 w-16" placeholder="+20/-5" onChange={e => set(v.id, "delta", e.target.value)} />
                <button type="button" className="ml-1 border rounded-full px-2 py-1" onClick={() => adjust(v)}>调整</button></td>
              <td className="p-2 whitespace-nowrap">
                <button type="button" className="bg-brand text-white rounded-full px-3 py-1 font-bold" onClick={() => saveRow(v)}>保存</button>
                <button type="button" className="ml-1 border rounded-full px-2 py-1" onClick={async () => {
                  const d = await callApi("/api/admin", { action: "variant.save", data: { id: v.id, active: !v.active } }); if (d.ok) router.refresh(); }}>
                  {v.active ? "停用" : "启用"}</button></td>
            </tr>))}</tbody></table></div>)}
    </div>
  );
}

// 商家：退货审核操作
export function ReturnActions({ r }: any) {
  const router = useRouter();
  const [reason, setReason] = useState(""); const [qcNote, setQcNote] = useState(""); const [noRestock, setNoRestock] = useState(!!r.noRestock);
  const [showRefund, setShowRefund] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [refundError, setRefundError] = useState("");
  const act = async (status: string) => {
    setBusy(true); if (status === "refunded") setRefundError("");
    try {
      const d = await callApi("/api/admin", { action: "return.review", id: r.id, status, reason, qcNote, noRestock });
      if (d?.ok) {
        if (status === "refunded") setResult({ refundAmount: r.refundAmount, destinationZh: destZh, commissionDeducted: 0, commissionDebt: 0, ...d });
        else router.refresh();
        return true;
      }
      const one = String(d?.error || "操作失败").split(/[。；;]/)[0];
      if (status === "refunded") setRefundError(one); else alert(one + "，请重试");
      return false;
    } catch {
      if (status === "refunded") setRefundError("网络异常，退款没发出去"); else alert("网络异常，请重试");
      return false;
    } finally { setBusy(false); }
  };
  const btn = "border rounded-full px-3 py-1 text-sm bg-white";
  const items = (() => { try { return JSON.parse(r.itemsJson || "[]"); } catch { return []; } })();
  const itemsTotal = items.reduce((sum: number, i: any) => sum + i.unitPrice * i.qty, 0);
  const destZh = refundDestinationText(r.order?.paymentMethod || "pix", true, r.refundMethod === "wallet");
  const refundState = refundStateOf({ refundId: r.mpRefundId, status: r.mpRefundStatus, markedRefunded: r.status === "refunded", wallet: r.refundMethod === "wallet" });
  const canRefund = ["qc_passed", "qc_failed"].includes(r.status) ||
    (r.returnType === "refund_only" && ["requested", "approved", "returning", "received", "qc_passed", "qc_failed"].includes(r.status));
  return (
    <div className="mt-2">
      <div className="flex gap-2 flex-wrap items-center">
        {r.status === "requested" && <>
          <button className="bg-brand text-white rounded-full px-4 py-1 text-sm font-bold" disabled={busy} onClick={() => act("approved")}>
            {r.returnType === "refund_only" ? "审核通过（仅退款）" : "审核通过（通知寄回）"}</button>
          <input className="border rounded-full px-3 py-1 text-sm" placeholder="驳回原因" value={reason} onChange={e => setReason(e.target.value)} />
          <button className={btn} disabled={busy} onClick={() => act("rejected")}>驳回</button></>}
        {r.returnType !== "refund_only" && ["approved", "returning"].includes(r.status) &&
          <button className="bg-brand text-white rounded-full px-4 py-1 text-sm font-bold" disabled={busy} onClick={() => act("received")}>确认收到退货</button>}
        {r.returnType !== "refund_only" && r.status === "received" && <>
          <input className="border rounded-full px-3 py-1 text-sm" placeholder="质检备注" value={qcNote} onChange={e => setQcNote(e.target.value)} />
          <button className="bg-green-600 text-white rounded-full px-4 py-1 text-sm font-bold" disabled={busy} onClick={() => act("qc_passed")}>质检通过（自动入库）</button>
          <button className={btn} disabled={busy} onClick={() => act("qc_failed")}>质检未通过</button></>}
        {r.returnType !== "refund_only" && !["refunded", "rejected", "cancelled"].includes(r.status) &&
          <label className="flex items-center gap-1 text-sm border rounded-full px-3 py-1 bg-amber-50" title="低值品退款不退货，库存不回补">
            <input type="checkbox" checked={noRestock} onChange={async e => { setNoRestock(e.target.checked);
              const d = await callApi("/api/admin", { action: "return.noRestock", id: r.id, noRestock: e.target.checked, reason: "商家设为退款不退货/不回库" });
              if (d.ok) router.refresh(); }} /> 永久发放/不回库</label>}
        {(canRefund || (r.status === "refunded" && refundState === "none" && r.resolution !== "exchange")) && !result &&
          <button className="bg-red-600 text-white rounded-full px-6 py-2.5 font-black text-base disabled:opacity-50" disabled={busy}
            onClick={() => { setRefundError(""); setShowRefund(true); }}>
            {busy ? "退款中…" : `退款给客户 ${brl(r.refundAmount)}`}</button>}
        {r.status === "refunded" && refundState !== "none" && !result &&
          <span className="flex items-center gap-2"><RefundStatusBadge state={refundState} zh /> <b>{brl(r.refundAmount)}</b></span>}
        {r.status === "refunded" && refundState === "none" && r.resolution !== "exchange" && !result &&
          <span className="text-sm font-bold text-red-700">⚠️ 钱还没退到客户，点红色按钮真退</span>}
      </div>
      {result && <div className="mt-3 bg-green-50 border border-green-200 text-green-800 rounded-2xl px-4 py-3 text-sm space-y-1">
        <div>✅ <b>已退款到账 {brl(result.refundAmount)}</b> → {result.destinationZh}</div>
        <RefundDetails zh rows={[
          ["Mercado Pago 退款ID", result.mpRefund?.refundId || ""],
          ["原始状态", result.mpRefund?.status || ""],
          ["扣回佣金", (result.commissionDeducted || 0) > 0 ? brl(result.commissionDeducted) : ""],
        ]} />
        <button className="font-bold underline" onClick={() => router.refresh()}>刷新列表</button>
      </div>}
      {showRefund && <RefundConfirmModal zh amount={r.refundAmount} busy={busy} error={refundError}
        destination={destZh} invoiceNote="已开的发票会自动取消"
        onCancel={() => setShowRefund(false)}
        onConfirm={async () => { if (await act("refunded")) setShowRefund(false); }} />}
    </div>
  );
}

"use client";
// 仓库操作面板：入库 / 手工出入库 / 盘点 / 预警阈值（调 /api/admin/warehouse，记流水+审计）
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "./AdminUI";

const btn = "border rounded-full px-4 py-1.5 text-sm font-bold bg-white disabled:opacity-50";
const primary = "bg-brand text-white rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-50";
const input = "border rounded-xl px-2 py-1.5 text-sm";

export function WarehousePanel({ rows, focusKey }: any) {
  const router = useRouter();
  const [key, setKey] = useState(focusKey && rows.some((r: any) => r.key === focusKey) ? focusKey : rows[0]?.key || "");
  const [qty, setQty] = useState("");
  const [counted, setCounted] = useState("");
  const [low, setLow] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const row = rows.find((r: any) => r.key === key);

  const run = async (body: any, confirmText?: string) => {
    if (!row) return;
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true); setMsg("");
    const d = await callApi("/api/admin/warehouse", { productId: row.productId, variantId: row.variantId, note, ...body });
    setBusy(false);
    if (d.ok) { setMsg(d.message || "完成"); setQty(""); setCounted(""); refreshKeepScroll(router); }
  };

  if (!rows.length) return null;
  return (
    <section id="warehouse-op" className="border-2 border-brand/30 rounded-2xl bg-cream p-4 text-sm space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <b className="text-base">🏭 仓库操作</b>
        <span className="text-gray-500">入库 / 出库调整 / 盘点 / 预警线，全部记库存流水</span>
        {msg && <span className="text-green-700 font-bold">{msg}</span>}
      </div>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-xs text-gray-500 flex-1 min-w-[260px]">选择 SKU / 商品（可打字筛选）
          <select value={key} onChange={e => { setKey(e.target.value); setLow(""); }} className={`${input} w-full bg-white`}>
            {rows.map((r: any) => (
              <option key={r.key} value={r.key}>{r.label}（可用 {r.stock}{r.locked ? ` · 锁定 ${r.locked}` : ""}{r.variantId ? ` · 预警线 ${r.lowStockAt}` : " · 单规格"}）</option>
            ))}
          </select></label>
        <label className="text-xs text-gray-500">备注（进流水）
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="如：到货批次/破损" className={`${input} w-40 bg-white`} /></label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <span className="flex gap-2 items-end">
          <label className="text-xs text-gray-500">入库数量
            <input type="number" min="1" step="1" value={qty} onChange={e => setQty(e.target.value)} className={`${input} w-24 bg-white block`} /></label>
          <button type="button" className={primary} disabled={busy || !parseInt(qty)}
            onClick={() => run({ action: "inbound", qty: parseInt(qty) })}>📥 入库</button>
          <button type="button" className={btn} disabled={busy || !parseInt(qty)}
            onClick={() => run({ action: "adjust", delta: -Math.abs(parseInt(qty)) }, `确认出库 ${Math.abs(parseInt(qty))} 件？（${row?.label}）`)}>📤 出库</button>
        </span>
        <span className="flex gap-2 items-end">
          <label className="text-xs text-gray-500">盘点实盘数（当前可用 {row?.stock ?? "-"}）
            <input type="number" min="0" step="1" value={counted} onChange={e => setCounted(e.target.value)} className={`${input} w-28 bg-white block`} /></label>
          <button type="button" className={btn} disabled={busy || counted === ""}
            onClick={() => run({ action: "stocktake", counted: parseInt(counted) },
              `确认盘点？${row?.label} 账面可用 ${row?.stock} → 实盘 ${counted}，差额记盘点流水。注意：待支付锁定量不在可用内，实盘请按可用口径数（货架实物 − 已锁定 ${row?.locked || 0}）。`)}>
            🔢 盘点调整</button>
        </span>
        <span className="flex gap-2 items-end">
          <label className="text-xs text-gray-500">低库存预警线{row?.variantId ? `（当前 ${row.lowStockAt}）` : "（单规格固定 10）"}
            <input type="number" min="0" step="1" value={low} onChange={e => setLow(e.target.value)}
              disabled={!row?.variantId} className={`${input} w-24 bg-white block disabled:opacity-50`} /></label>
          <button type="button" className={btn} disabled={busy || !row?.variantId || low === ""}
            onClick={() => run({ action: "lowStock", lowStockAt: parseInt(low) })}>⚠️ 保存预警线</button>
        </span>
      </div>
    </section>
  );
}

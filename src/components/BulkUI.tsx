"use client";
// 批量操作面板：产品批量上下架 / 库存批量调增减 / 代理批量审核（全选/反选）
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "./AdminUI";

function useSelection(ids: string[]) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return { sel, toggle, all: () => setSel(new Set(ids)), invert: () => setSel(new Set(ids.filter(i => !sel.has(i)))), clear: () => setSel(new Set()) };
}
const btn = "border rounded-full px-3 py-1.5 text-sm font-bold bg-white";
const primary = "bg-brand text-white rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-50";

export function ProductBulkBar({ products }: any) {
  const router = useRouter(); const { sel, toggle, all, invert, clear } = useSelection(products.map((p: any) => p.id));
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false); const [confirmStep, setConfirmStep] = useState(0);
  const [priceField, setPriceField] = useState("price"); const [priceMode, setPriceMode] = useState("percent"); const [priceValue, setPriceValue] = useState("");
  const bulkPrice = async () => {
    const value = parseFloat(priceValue);
    if (!sel.size || !value) return;
    const label = priceField === "price" ? "零售价" : "供货价（含银/金等级价）";
    const how = priceMode === "percent" ? `${value > 0 ? "+" : ""}${value}%` : `${value > 0 ? "+" : ""}R$${value.toFixed(2)}`;
    if (!confirm(`确认批量改价？已选 ${sel.size} 款商品的${label} ${how}，其全部 SKU 同步调整。`)) return;
    setBusy(true);
    const d = await callApi("/api/admin/bulk-price", { ids: [...sel], field: priceField, mode: priceMode, value });
    setBusy(false);
    if (d.ok) { setMsg(d.message); setPriceValue(""); refreshKeepScroll(router); }
  };
  const selected = products.filter((p: any) => sel.has(p.id));
  const run = async (active: boolean) => { setBusy(true); const d = await callApi("/api/admin", { action: "product.bulkActive", ids: [...sel], active }); setBusy(false);
    if (d.ok) { setMsg(`已${active ? "上架" : "下架"} ${d.done} 款`); refreshKeepScroll(router); } };
  const bulkDelete = async () => { setBusy(true); const d = await callApi("/api/admin", { action: "product.bulkDelete", ids: [...sel] }); setBusy(false); setConfirmStep(0);
    if (d.ok) { setMsg(`已删除 ${d.deleted} 款${d.deactivated ? `，${d.deactivated} 款有订单已改为下架` : ""}${d.failed?.length ? `，失败 ${d.failed.length}` : ""}`); clear(); refreshKeepScroll(router); } };
  return <section className="border-2 border-brand/30 rounded-2xl bg-cream p-4 text-sm space-y-3 sticky top-20 z-20 shadow-sm">
    <div className="flex flex-wrap gap-2 items-center"><b className="text-base">批量操作</b><span className="text-gray-500">已选 {sel.size}/{products.length}</span>
      <label className="flex items-center gap-1.5 font-bold cursor-pointer"><input type="checkbox" className="w-4 h-4" checked={products.length > 0 && sel.size === products.length} ref={(el: any) => { if (el) el.indeterminate = sel.size > 0 && sel.size < products.length; }} onChange={e => e.target.checked ? all() : clear()} />全选</label>
      <button type="button" className={btn} onClick={invert}>反选</button>
      <button type="button" className={btn} disabled={!sel.size} onClick={clear}>取消选择</button>
      <button type="button" className={primary} disabled={!sel.size || busy} onClick={() => run(true)}>批量上架</button>
      <button type="button" className={btn} disabled={!sel.size || busy} onClick={() => run(false)}>批量下架</button>
      <button type="button" className="bg-red-600 text-white rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-50" disabled={!sel.size || busy} onClick={() => setConfirmStep(1)}>批量删除</button>
      {msg && <span className="text-green-700 font-bold">{msg}</span>}</div>
    <div className="flex flex-wrap gap-2 items-center border-t border-brand/20 pt-2">
      <b>批量改价</b>
      <select value={priceField} onChange={e => setPriceField(e.target.value)} className="border rounded-full px-3 py-1.5 bg-white">
        <option value="price">零售价</option><option value="agentPrice">供货价（含银/金）</option></select>
      <select value={priceMode} onChange={e => setPriceMode(e.target.value)} className="border rounded-full px-3 py-1.5 bg-white">
        <option value="percent">按百分比 %</option><option value="fixed">按固定额 R$</option></select>
      <input type="number" step="0.01" value={priceValue} onChange={e => setPriceValue(e.target.value)}
        placeholder={priceMode === "percent" ? "如 10 或 -5" : "如 2.50 或 -1"} className="border rounded-full px-3 py-1.5 w-32 bg-white" />
      <button type="button" className={primary} disabled={!sel.size || busy || !parseFloat(priceValue)} onClick={bulkPrice}>
        对已选 {sel.size} 款改价（SKU 同步）</button>
      <span className="text-xs text-gray-500">负数=降价；任一商品调后 ≤0 整批不执行</span>
    </div>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 max-h-44 overflow-auto pr-1">{products.map((p: any) =>
      <label key={p.id} className="flex items-center gap-2 cursor-pointer bg-white/70 rounded-lg px-2 py-1.5"><input type="checkbox" className="w-4 h-4 shrink-0" checked={sel.has(p.id)} onChange={() => toggle(p.id)} /><span className="truncate">{p.nameZh}{p.active ? "" : "（下架）"}</span></label>)}</div>
    {confirmStep > 0 && <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl">
        <h3 className="font-black text-lg text-red-600">{confirmStep === 1 ? "确认批量删除？" : "再次确认删除"}</h3>
        <p>{confirmStep === 1 ? `将处理已选 ${sel.size} 款产品。无订单产品会被永久删除；有订单产品只下架、不删除。` : `真的要删除这 ${sel.size} 款吗？此操作不可恢复。`}</p>
        <div className="max-h-28 overflow-auto text-gray-600">{selected.map((p: any) => <div key={p.id}>• {p.nameZh}</div>)}</div>
        <div className="flex justify-end gap-2"><button type="button" className={btn} disabled={busy} onClick={() => setConfirmStep(0)}>取消</button>
          {confirmStep === 1 ? <button type="button" className="bg-red-600 text-white rounded-full px-4 py-1.5 font-bold" onClick={() => setConfirmStep(2)}>确认，继续</button>
          : <button type="button" className="bg-red-600 text-white rounded-full px-4 py-1.5 font-bold disabled:opacity-50" disabled={busy} onClick={bulkDelete}>{busy ? "删除中…" : "确认删除"}</button>}</div>
      </div></div>}
  </section>;
}
export function StockBulkBar({ rows }: any) {
  const router = useRouter(); const { sel, toggle, all, invert } = useSelection(rows.map((r: any) => r.key));
  const [delta, setDelta] = useState("10"); const [msg, setMsg] = useState("");
  const run = async () => { const items = rows.filter((r: any) => sel.has(r.key)).map((r: any) => ({ productId: r.productId, variantId: r.variantId, delta: parseInt(delta || "0") }));
    const d = await callApi("/api/admin", { action: "stock.bulkAdjust", items, note: "批量调库存" });
    if (d.ok) { setMsg(`成功 ${d.done}，失败 ${d.failed.length}`); refreshKeepScroll(router); } };
  return <section className="border rounded-2xl bg-cream p-4 text-sm space-y-2">
    <div className="flex flex-wrap gap-2 items-center"><b>批量调库存</b><span className="text-gray-500">已选 {sel.size}/{rows.length}</span>
      <button type="button" className={btn} onClick={all}>全选</button><button type="button" className={btn} onClick={invert}>反选</button>
      <label>每行增减 <input type="number" value={delta} onChange={e => setDelta(e.target.value)} className="border rounded-xl px-2 py-1 w-20" /></label>
      <button type="button" className={primary} disabled={!sel.size || !parseInt(delta || "0")} onClick={run}>批量调整（记流水）</button>{msg && <span className="text-green-700">{msg}</span>}</div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 max-h-32 overflow-auto">{rows.map((r: any) =>
      <label key={r.key} className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={sel.has(r.key)} onChange={() => toggle(r.key)} />{r.label}（{r.stock}）</label>)}</div>
  </section>;
}
export function AgentBulkBar({ agents }: any) {
  const router = useRouter(); const { sel, toggle, all, invert } = useSelection(agents.map((a: any) => a.id));
  const [msg, setMsg] = useState("");
  const run = async (action: string, status: string) => { const d = await callApi("/api/admin", { action, ids: [...sel], status });
    if (d.ok) { setMsg(`成功 ${d.done}，失败 ${d.failed.length}${d.failed.length ? "（" + d.failed.map((f: any) => f.slug || f.id).join(",") + "）" : ""}`); refreshKeepScroll(router); } };
  return <section className="border rounded-2xl bg-cream p-4 text-sm space-y-2">
    <div className="flex flex-wrap gap-2 items-center"><b>批量审核</b><span className="text-gray-500">已选 {sel.size}/{agents.length}</span>
      <button type="button" className={btn} onClick={all}>全选</button><button type="button" className={btn} onClick={invert}>反选</button>
      <button type="button" className={primary} disabled={!sel.size} onClick={() => run("agent.bulkIdentityReview", "approved")}>批量通过实名</button>
      <button type="button" className={primary} disabled={!sel.size} onClick={() => run("agent.bulkReview", "approved")}>批量开通代理</button>
      <button type="button" className={btn} disabled={!sel.size} onClick={() => run("agent.bulkReview", "rejected")}>批量拒绝</button>{msg && <span className="text-green-700">{msg}</span>}</div>
    <div className="flex flex-wrap gap-x-4 gap-y-1">{agents.map((a: any) =>
      <label key={a.id} className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={sel.has(a.id)} onChange={() => toggle(a.id)} />{a.storeName}（实名 {a.identityStatus} · {a.status}）</label>)}</div>
  </section>;
}

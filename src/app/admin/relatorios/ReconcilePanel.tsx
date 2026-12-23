"use client";
// 收款对账面板：本地差异视图（服务端已标记）+ 在线核对按钮（调 /api/admin/finance-reconcile，finance 权限）。
import { useState } from "react";

export default function ReconcilePanel({ rows, configured, mode }: {
  rows: any[]; configured: boolean; mode: string;
}) {
  const [results, setResults] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  async function run(orderId?: string) {
    setBusy(orderId || "batch"); setMsg("");
    try {
      const r = await fetch("/api/admin/finance-reconcile", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderId ? { orderId } : {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) { setMsg(d.error || `对账失败（${r.status}）`); return; }
      const map: Record<string, any> = {};
      for (const x of d.results || []) map[x.code] = x;
      setResults(prev => ({ ...prev, ...map }));
      const diff = (d.results || []).filter((x: any) => x.diffs?.length).length;
      setMsg(`已核对 ${(d.results || []).length} 笔，差异 ${diff} 笔（MP ${d.mode === "live" ? "正式" : "测试"}环境）。差异明细见各行下方；已自动同步/冻结的会标注处理结果。`);
    } catch { setMsg("网络错误，对账未执行，请重试"); }
    finally { setBusy(""); }
  }
  const diffCount = rows.filter(r => r.localDiffs.length).length;
  return (
    <section id="conciliacao" className="border rounded-2xl p-4 bg-white">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h2 className="font-black flex-1">🧾 收款对账（Mercado Pago ↔ 本地订单）</h2>
        <button disabled={!!busy || !configured} onClick={() => run()}
          className="bg-brand text-white font-bold px-4 py-2 rounded-full text-sm disabled:opacity-40">
          {busy === "batch" ? "核对中…" : "批量核对最近20笔"}</button>
      </div>
      <p className="text-sm text-gray-500 mb-3">
        {configured
          ? <>MP 凭据已配置（{mode === "live" ? "正式" : "测试"}环境），可在线核对：逐笔比对 MP 状态/金额/外部引用；MP 已到账而本地未付的自动同步，MP 退款/拒付自动标记并冻结佣金，其余差异只标记待人工处理。</>
          : <>⚠️ Mercado Pago 凭据未配置，暂不能在线核对（去 <a className="text-brand font-bold" href="/admin/pagamentos">支付与收款</a> 填写密钥并启用）；下方为本地对账视图，先看本地状态自相矛盾的单。</>}
        {" "}本地差异标记 {diffCount} 笔（近 {rows.length} 笔订单）。订单无 paidAt 字段，以订单状态/支付状态/paymentId 核对。</p>
      {msg && <p className="text-sm bg-cream border rounded-2xl px-4 py-2 mb-3">{msg}</p>}
      <div className="space-y-1 text-sm overflow-x-auto">
        {rows.map(r => { const res = results[r.code]; return (
          <div key={r.id} className="border-b last:border-0 py-2 min-w-[720px]">
            <div className="flex flex-wrap gap-2 items-center">
              <a className="font-bold text-brand" href={`/admin/pedidos?q=${encodeURIComponent(r.code)}`}>{r.code}</a>
              <span className="text-gray-400">{r.date}</span>
              <span>{r.method} · <b>{r.totalText}</b></span>
              <span className="text-gray-500">订单 {r.status} / 支付 {r.paymentStatus}</span>
              <span className="text-gray-400 break-all">paymentId: {r.paymentId || "—"}</span>
              {r.localDiffs.map((d: string) => <span key={d} className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">⚠️ {d}</span>)}
              {!r.localDiffs.length && !res && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-green-100 text-green-700">本地一致</span>}
              <button disabled={!!busy || !configured} onClick={() => run(r.id)}
                className="ml-auto border rounded-full px-3 py-1 text-xs font-bold disabled:opacity-40">
                {busy === r.id ? "核对中…" : "与 MP 核对"}</button>
            </div>
            {res && <div className={`mt-1 text-xs ${res.diffs?.length ? "text-red-700" : "text-green-700"}`}>
              MP 状态 {res.mpStatus || "—"}{res.mpAmount != null ? ` · MP 金额 R$ ${Number(res.mpAmount).toFixed(2)}` : ""}
              {res.diffs?.length ? ` · 差异：${res.diffs.join("；")}` : " · ✅ 与本地一致"}
              {res.action ? ` · 处理：${res.action}` : ""}</div>}
          </div>); })}
        {rows.length === 0 && <p className="text-gray-400">暂无订单</p>}
      </div>
    </section>
  );
}

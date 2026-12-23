"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "@/components/AdminUI";
import { brl } from "@/lib/utils";

// 提现批量处理列表（代理佣金 / 买家钱包共用）：状态筛选、搜索、勾选、
// 批量批准、导出 Pix 打款清单 CSV、批量标记已打款、批量拒绝。
const STATUS: Record<string, string> = {
  pending: "⏳ 待审核", approved: "✅ 已批准·待打款", paid: "💸 已打款",
  rejected: "❌ 已驳回", cancelled: "已取消",
};
const maskDoc = (d: string) => d?.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`
  : d?.length === 14 ? `**.***.***/${d.slice(8, 12)}-**` : d || "-";

export default function WithdrawalBulkList({ kind, title, hint, items }: {
  kind: "agent" | "customer"; title: string; hint?: string; items: any[];
}) {
  const router = useRouter();
  const prefix = kind === "agent" ? "withdrawal" : "customerWithdrawal";
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => {
    const c: Record<string, number> = { "": items.length };
    for (const w of items) c[w.status] = (c[w.status] || 0) + 1;
    return c;
  }, [items]);
  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return items.filter(w => (!status || w.status === status) &&
      (!kw || [w.id, w.name, w.email, w.pixKey, w.document].some(f => String(f || "").toLowerCase().includes(kw))));
  }, [items, status, q]);
  const selected = filtered.filter(w => sel.has(w.id));
  const selTotal = selected.reduce((s, w) => s + w.amount, 0);
  const allChecked = filtered.length > 0 && filtered.every(w => sel.has(w.id));

  const toggle = (id: string) => setSel(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const toggleAll = () => setSel(prev => {
    const n = new Set(prev);
    if (allChecked) filtered.forEach(w => n.delete(w.id)); else filtered.forEach(w => n.add(w.id));
    return n;
  });

  const actOne = async (body: any) => { const d = await callApi("/api/admin", body); if (d.ok) refreshKeepScroll(router); };
  const bulk = async (to: string) => {
    if (!selected.length || busy) return;
    const label = to === "approved" ? "批量批准" : to === "paid" ? "批量标记已打款" : "批量拒绝";
    let reason = "";
    if (to === "rejected") {
      reason = prompt(`驳回原因（${kind === "customer" ? "买家可见，余额退回其钱包" : "可选"}）`) || "";
      if (kind === "customer" && !reason.trim()) return;
    } else if (!confirm(`${label}：已选 ${selected.length} 笔，合计 ${brl(selTotal)}。` +
      (to === "paid" ? "\n请确认已按 Pix 清单逐笔打款，且收款人 CPF/CNPJ 与账户证件一致。" : "") + "\n不符合状态的会自动跳过。继续？")) return;
    setBusy(true);
    const d = await callApi("/api/admin", { action: `${prefix}.bulkReview`, ids: selected.map(w => w.id), status: to, reason });
    setBusy(false);
    if (d.ok) {
      alert(`${label}完成：成功 ${d.done} 笔（${brl(d.totalAmount || 0)}）` +
        (d.skipped?.length ? `\n跳过 ${d.skipped.length} 笔（状态不符）：\n` + d.skipped.slice(0, 10).map((s: any) => `· ${s.error}`).join("\n") : ""));
      setSel(new Set()); refreshKeepScroll(router);
    }
  };
  const exportCsv = async (useSelection: boolean) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/withdrawals-export", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: kind, ids: useSelection ? selected.map(w => w.id) : [], status, q }) });
      if (!res.ok) { alert("导出失败：" + (await res.text())); return; }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `pix-pagamentos-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click(); URL.revokeObjectURL(a.href);
    } finally { setBusy(false); }
  };

  const tabs = ["", "pending", "approved", "paid", "rejected", ...(kind === "customer" ? ["cancelled"] : [])];
  const btn = "text-sm border rounded-full px-3 py-1.5 hover:bg-gray-50 disabled:opacity-40";
  return (
    <section>
      <h2 className="font-black mb-1">{title}</h2>
      {hint && <p className="text-xs text-gray-500 mb-3">{hint}</p>}
      <div className="flex flex-wrap gap-2 items-center mb-3">
        {tabs.map(t => (
          <button key={t || "all"} onClick={() => setStatus(t)}
            className={`text-sm rounded-full px-3 py-1.5 border ${status === t ? "bg-brand text-white border-brand" : "hover:bg-gray-50"}`}>
            {t ? STATUS[t] : "全部"} ({counts[t] || 0})</button>))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索 姓名/店铺/邮箱/Pix/单号"
          className="border rounded-full px-3 py-1.5 text-sm flex-1 min-w-[180px]" />
        <button className={btn} disabled={busy || !filtered.length} onClick={() => exportCsv(false)}>⬇ 导出当前筛选 CSV</button>
      </div>
      <div className="flex flex-wrap gap-2 items-center mb-3 bg-gray-50 border rounded-2xl px-3 py-2">
        <label className="text-sm font-bold flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={allChecked} onChange={toggleAll} className="w-4 h-4" /> 全选当前筛选</label>
        <span className="text-sm text-gray-600">已选 <b>{selected.length}</b> 笔 · 合计 <b>{brl(selTotal)}</b></span>
        <span className="flex-1" />
        <button className={btn} disabled={busy || !selected.length} onClick={() => bulk("approved")}>批量批准</button>
        <button className={btn} disabled={busy || !selected.length} onClick={() => exportCsv(true)}>⬇ 导出已选 Pix 清单 CSV</button>
        <button className="text-sm bg-brand text-white rounded-full px-3 py-1.5 disabled:opacity-40"
          disabled={busy || !selected.length} onClick={() => bulk("paid")}>批量标记已打款</button>
        <button className={btn} disabled={busy || !selected.length} onClick={() => bulk("rejected")}>批量拒绝</button>
        {sel.size > 0 && <button className={btn} onClick={() => setSel(new Set())}>清除选择</button>}
      </div>
      {filtered.length === 0 && <p className="text-gray-400 text-sm">暂无符合条件的提现申请</p>}
      <div className="space-y-2">{filtered.map(w => (
        <div key={w.id} className={`border rounded-2xl p-4 bg-white text-sm flex flex-wrap gap-3 items-center ${sel.has(w.id) ? "ring-2 ring-brand/40" : ""}`}>
          <input type="checkbox" checked={sel.has(w.id)} onChange={() => toggle(w.id)} className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-[240px]">
            <b>{w.name || w.email}</b>{w.email && w.name ? ` · ${w.email}` : ""} · <b>{brl(w.amount)}</b><br />
            <span className="text-gray-600">Pix{w.pixKeyType ? ` (${w.pixKeyType})` : ""}: <code className="bg-gray-100 rounded px-1.5 py-0.5">{w.pixKey}</code></span><br />
            <span className="text-gray-500">账户{(w.documentType || "cpf").toUpperCase()}: {maskDoc(w.document || "")}
              {["cpf", "cnpj"].includes(w.pixKeyType) && (String(w.pixKey).replace(/\D/g, "") === w.document
                ? <b className="text-green-700"> · 与 Pix 密钥一致 ✓</b>
                : <b className="text-red-600"> · ⚠️ 与 Pix 密钥不一致，勿打款</b>)}
              {" · "}{new Date(w.createdAt).toLocaleString("zh-CN")}</span>
            {w.rejectReason && <div className="text-red-500">驳回原因：{w.rejectReason}</div>}
            {w.paidAt && <div className="text-green-700">打款时间：{new Date(w.paidAt).toLocaleString("zh-CN")}</div>}
          </span>
          <span className="font-bold">{STATUS[w.status] || w.status}</span>
          {w.status === "pending" && <>
            <button className={btn} onClick={() => actOne({ action: `${prefix}.review`, id: w.id, status: "approved" })}>批准</button>
            <button className={btn} onClick={() => {
              const reason = prompt(kind === "customer" ? "驳回原因（买家可见，余额将退回其钱包）" : "拒绝原因（可选）");
              if (kind === "customer" && !reason?.trim()) return;
              if (reason !== null) actOne({ action: `${prefix}.review`, id: w.id, status: "rejected", reason });
            }}>拒绝</button>
          </>}
          {w.status === "approved" && <>
            <button className="text-sm bg-brand text-white rounded-full px-3 py-1.5"
              onClick={() => { if (confirm(`确认已向 Pix ${w.pixKey} 打款 ${brl(w.amount)}，且收款人 CPF/CNPJ 与账户一致？`)) actOne({ action: `${prefix}.review`, id: w.id, status: "paid" }); }}>标记已打款</button>
            <button className={btn} onClick={() => {
              const reason = prompt(kind === "customer" ? "驳回原因（买家可见，余额将退回其钱包）" : "拒绝原因（可选）");
              if (kind === "customer" && !reason?.trim()) return;
              if (reason !== null) actOne({ action: `${prefix}.review`, id: w.id, status: "rejected", reason });
            }}>拒绝</button>
          </>}
        </div>))}</div>
    </section>
  );
}

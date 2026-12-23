"use client";
// 代理管理补齐工具：佣金比例/等级任意编辑 + 冻结/解冻/封禁/警告（调 /api/admin/agent-admin）
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "./AdminUI";

const btn = "text-sm border rounded-full px-3 py-1 bg-white disabled:opacity-50";
const primary = "text-sm bg-brand text-white font-bold rounded-full px-3 py-1 disabled:opacity-50";
const input = "border rounded-full px-3 py-1 text-sm bg-white";

export default function AgentAdminTools({ agent }: any) {
  const router = useRouter();
  const [pct, setPct] = useState(String(Math.round(agent.commissionRate * 1000) / 10));
  const [level, setLevel] = useState(agent.level || "bronze");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (body: any, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true); setMsg("");
    const d = await callApi("/api/admin/agent-admin", { id: agent.id, ...body });
    setBusy(false);
    if (d.ok) { setMsg(d.message || "完成"); refreshKeepScroll(router); }
  };

  const penalty = agent.penaltyStatus || "none";
  return (
    <div className="flex flex-wrap gap-2 items-center bg-cream/60 rounded-xl px-3 py-2">
      <b className="text-xs text-gray-500">佣金/等级</b>
      <label className="flex items-center gap-1 text-xs text-gray-500">
        <input type="number" min="0" max="25" step="0.5" value={pct} onChange={e => setPct(e.target.value)} className={`${input} w-20`} />%
      </label>
      <select value={level} onChange={e => setLevel(e.target.value)} className={input}>
        <option value="bronze">青铜 bronze</option>
        <option value="silver">白银 silver</option>
        <option value="gold">黄金 gold</option>
      </select>
      <button type="button" className={primary} disabled={busy}
        onClick={() => run({ action: "commission", commissionPercent: parseFloat(pct), level })}>保存佣金</button>
      <span className="text-gray-300">|</span>
      <b className="text-xs text-gray-500">处罚状态：{penalty === "none" ? "正常" : penalty}{agent.penaltyNote ? `（${agent.penaltyNote}）` : ""}</b>
      <input value={reason} onChange={e => setReason(e.target.value)} placeholder="冻结/封禁原因（必填，通知代理）" className={`${input} w-52`} />
      {penalty !== "frozen" && penalty !== "banned" && (
        <button type="button" className={btn} disabled={busy}
          onClick={() => run({ action: "penalty", penalty: "freeze", reason }, `确认冻结代理 ${agent.storeName}？冻结后不能铺货/提现。`)}>🧊 冻结</button>)}
      {(penalty === "frozen" || penalty === "warned") && (
        <button type="button" className={primary} disabled={busy}
          onClick={() => run({ action: "penalty", penalty: "unfreeze", reason })}>解冻/解除</button>)}
      {penalty !== "banned" && (
        <button type="button" className="text-sm border border-red-300 text-red-600 rounded-full px-3 py-1 bg-white disabled:opacity-50" disabled={busy}
          onClick={() => run({ action: "penalty", penalty: "ban", reason }, `确认封禁代理 ${agent.storeName}？将同时停用其店铺。`)}>封禁</button>)}
      {msg && <span className="text-green-700 font-bold">{msg}</span>}
    </div>
  );
}

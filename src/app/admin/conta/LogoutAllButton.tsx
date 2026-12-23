"use client";
import { useState } from "react";

// 退出所有其他设备：调 POST /api/auth/logout-all（tokenVersion+1，当前会话换新 cookie 不掉线）。
export default function LogoutAllButton() {
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm("确认退出所有其他设备？其他电脑/手机上的登录会立即失效，本机保持登录。")) return;
    setBusy(true); setMsg(""); setOk(false);
    const r = await fetch("/api/auth/logout-all", { method: "POST" });
    const d = await r.json().catch(() => ({})); setBusy(false);
    if (d.ok) { setOk(true); setMsg(d.message || "已退出所有其他设备。"); }
    else setMsg(d.error || "操作失败，请重试。");
  };
  return (
    <div>
      <button type="button" disabled={busy} onClick={run}
        className="border border-red-300 text-red-600 font-black rounded-full px-6 py-3 disabled:opacity-50">
        {busy ? "处理中..." : "🚪 退出所有其他设备"}</button>
      {msg && <p className={`mt-2 text-sm font-bold ${ok ? "text-green-700" : "text-red-600"}`}>{msg}</p>}
    </div>
  );
}

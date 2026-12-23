"use client";
import { useState } from "react";
import PasswordStrength from "@/components/PasswordStrength";
import { validatePassword } from "@/lib/password";

// 管理员账号与密码：系统设置顶部醒目入口。改登录邮箱/密码都需校验当前密码；
// 改密后其他设备会话失效，当前会话自动换新 token 不掉线。
export default function AdminAccount({ email, name }: { email: string; name: string }) {
  const [curEmail, setCurEmail] = useState(email);
  const [newEmail, setNewEmail] = useState("");
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);

  const submit = async (e: any) => {
    e.preventDefault(); setMsg(""); setOk(false);
    const emailChanged = !!newEmail.trim() && newEmail.trim().toLowerCase() !== curEmail.toLowerCase();
    const pwChanged = !!next;
    if (!emailChanged && !pwChanged) { setMsg("没有要修改的内容：填新邮箱或新密码再保存。"); return; }
    if (pwChanged) {
      const pw = validatePassword(next);
      if (!pw.ok) { setMsg("新密码太简单：至少8位，且必须同时包含字母和数字。"); return; }
      if (next !== confirm) { setMsg("两次输入的新密码不一致。"); return; }
      if (next === cur) { setMsg("新密码不能和当前密码相同。"); return; }
    }
    setBusy(true);
    const r = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: cur, newPassword: pwChanged ? next : undefined,
        newEmail: emailChanged ? newEmail.trim() : undefined }) });
    const d = await r.json().catch(() => ({})); setBusy(false);
    if (d.ok) {
      setOk(true); setMsg(d.message || "已修改。");
      if (d.email) { setCurEmail(d.email); setNewEmail(""); }
      setCur(""); setNext(""); setConfirm("");
    } else setMsg(d.error || "修改失败，请重试。");
  };

  const input = "w-full border rounded-xl px-4 py-3 bg-white";
  return (
    <section className="border-2 border-black rounded-2xl p-4 bg-amber-50">
      <div className="font-black text-lg">🔐 管理员账号与密码</div>
      <p className="text-sm text-gray-600 mt-1">
        当前登录账号：<b className="text-black">{curEmail}</b>{name ? `（${name}）` : ""}。
        在这里改登录邮箱和密码，改之前要输入当前密码；改密后其他设备会自动退出登录，本机不用重新登录。
      </p>
      <form onSubmit={submit} className="mt-4 grid sm:grid-cols-2 gap-3">
        <label className="text-sm font-bold">新登录邮箱（不改留空）
          <input type="email" autoComplete="email" className={`${input} mt-1 font-normal`}
            placeholder={curEmail} value={newEmail} onChange={e => setNewEmail(e.target.value)} /></label>
        <label className="text-sm font-bold">当前密码（必填）
          <input type="password" required autoComplete="current-password" className={`${input} mt-1 font-normal`}
            placeholder="输入当前密码确认身份" value={cur} onChange={e => setCur(e.target.value)} /></label>
        <label className="text-sm font-bold">新密码（不改留空，至少8位含字母+数字）
          <input type="password" autoComplete="new-password" className={`${input} mt-1 font-normal`}
            placeholder="新密码" value={next} onChange={e => setNext(e.target.value)} /></label>
        <label className="text-sm font-bold">再输入一次新密码
          <input type="password" autoComplete="new-password" className={`${input} mt-1 font-normal`}
            placeholder="重复新密码" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        {next && <div className="sm:col-span-2"><PasswordStrength value={next} zh /></div>}
        {msg && <p className={`sm:col-span-2 text-sm font-bold ${ok ? "text-green-700" : "text-red-600"}`}>{msg}</p>}
        <button disabled={busy} className="sm:col-span-2 bg-black text-white font-black py-3.5 rounded-full disabled:opacity-50">
          {busy ? "保存中..." : "保存账号 / 密码修改"}</button>
      </form>
    </section>
  );
}

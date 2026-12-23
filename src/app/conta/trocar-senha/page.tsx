"use client";
import { useEffect, useState } from "react";
import PasswordStrength from "@/components/PasswordStrength";
import { validatePassword } from "@/lib/password";

// 代理审核通过后首次登录强制改密：太简单拒绝（≥8位含字母+数字），改完才进代理后台。
export default function TrocarSenha() {
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false); const [role, setRole] = useState("");
  useEffect(() => { // 未登录先去登录；已改过密的代理直接进后台
    fetch("/api/auth/me").then(r => r.json()).then(d => {
      if (!d.user) location.href = "/conta?tab=login";
      else { setRole(d.user.role); if (!d.user.mustChangePassword) location.href = d.user.role === "agent" ? "/agent" : d.user.role === "admin" ? "/admin" : "/conta"; }
    }).catch(() => {});
  }, []);
  const submit = async (e: any) => {
    e.preventDefault(); setMsg("");
    const pw = validatePassword(next);
    if (!pw.ok) { setMsg(zh ? "新密码太简单：至少8位，且必须同时包含字母和数字。" : "Senha fraca: mínimo 8 caracteres, com letras e números."); return; }
    if (next !== confirm) { setMsg(zh ? "两次输入的新密码不一致。" : "As senhas não coincidem."); return; }
    if (next === cur) { setMsg(zh ? "新密码不能和当前密码相同。" : "A nova senha deve ser diferente da atual."); return; }
    setBusy(true);
    const r = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: cur, newPassword: next }) });
    const d = await r.json().catch(() => ({})); setBusy(false);
    if (d.ok) location.href = d.redirect || (role === "agent" ? "/agent" : "/conta"); else setMsg(d.error || "Erro");
  };
  const input = "w-full border rounded-xl px-4 py-3";
  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <h1 className="text-center"><img src="/logo.png" alt="PEIRUMAN" className="h-16 sm:h-20 w-auto mx-auto" /></h1>
      <div className="mt-6 bg-black text-white rounded-2xl p-5">
        <div className="font-black text-lg">🔐 {zh ? "先改个安全密码" : "Troque sua senha"}</div>
        <p className="text-sm text-white/80 mt-1">{zh
          ? "为了账号安全，登录后必须先修改密码（临时密码只能用这一次）。太简单的密码会被拒绝，改完即可正常使用。"
          : "Para proteger sua conta, troque a senha temporária agora. Senhas fracas serão recusadas."}</p>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <input type="password" required autoComplete="current-password" className={input}
          placeholder={zh ? "当前密码" : "Senha atual"} value={cur} onChange={e => setCur(e.target.value)} />
        <input type="password" required autoComplete="new-password" className={input}
          placeholder={zh ? "新密码（至少8位，含字母+数字）" : "Nova senha (mín. 8, letras e números)"}
          value={next} onChange={e => setNext(e.target.value)} />
        <PasswordStrength value={next} zh={zh} />
        <input type="password" required autoComplete="new-password" className={input}
          placeholder={zh ? "再输入一次新密码" : "Repita a nova senha"} value={confirm} onChange={e => setConfirm(e.target.value)} />
        {msg && <p className="text-red-600 text-sm">{msg}</p>}
        <button disabled={busy} className="w-full bg-black text-white font-black py-4 rounded-full disabled:opacity-50">
          {busy ? "..." : zh ? "修改密码并进入 →" : "Trocar senha e entrar →"}</button>
        <button type="button" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); location.href = "/conta?tab=login"; }}
          className="w-full text-sm text-gray-400 font-bold py-1">{zh ? "退出登录" : "Sair"}</button>
      </form>
    </div>
  );
}

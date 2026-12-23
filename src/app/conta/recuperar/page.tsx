"use client";
import { useEffect, useState } from "react";
import PasswordStrength from "@/components/PasswordStrength";
export default function Recover() {
  const [msg, setMsg] = useState(""); const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [mode, setMode] = useState<"email"|"document">("email"); const [doc, setDoc] = useState(""); const [masked, setMasked] = useState(""); const [cool, setCool] = useState(0);
  const params = typeof window !== "undefined" ? new URLSearchParams(location.search) : null;
  const token = params?.get("token") || ""; const verify = params?.get("verify") || "";
  useEffect(() => { if (verify) fetch(`/api/auth/verify-email?token=${verify}`).then(r => r.json())
    .then(d => setMsg(d.ok ? "E-mail confirmado ✓ / 邮箱验证成功" : d.error)); }, [verify]);
  const input = "w-full border rounded-xl px-4 py-3";
  return <div className="max-w-md mx-auto px-4 py-14 space-y-4">
    <h1 className="text-2xl font-black">{token ? "Nova senha / 设置新密码" : "Recuperar conta / 找回账号"}</h1>
    {msg && <p className="bg-cream border rounded-xl p-3 text-sm">{msg}</p>}
    {!token && !verify && <form className="space-y-3" onSubmit={async e => { e.preventDefault(); if (cool > 0) return;
      const d = await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mode === "email" ? { email } : { document: doc }) }).then(r => r.json());
      setMsg(d.message); setMasked(d.maskedEmail || ""); setCool(60);
      const t = setInterval(() => setCool(c => { if (c <= 1) { clearInterval(t); return 0; } return c - 1; }), 1000); }}>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setMode("email")} className={`py-2.5 rounded-full font-bold border ${mode === "email" ? "bg-brand text-white" : "bg-white"}`}>E-mail / 邮箱找回</button>
        <button type="button" onClick={() => setMode("document")} className={`py-2.5 rounded-full font-bold border ${mode === "document" ? "bg-brand text-white" : "bg-white"}`}>CPF/CNPJ / 证件找回</button></div>
      {mode === "email"
        ? <input required type="email" className={input} placeholder="E-mail cadastrado / 注册邮箱" value={email} onChange={e => setEmail(e.target.value)} />
        : <><input required inputMode="numeric" className={input} placeholder="CPF ou CNPJ / 注册时填的CPF/CNPJ" value={doc} onChange={e => setDoc(e.target.value)} />
          <p className="text-xs text-gray-500">Esqueceu o e-mail? Informe o CPF/CNPJ do cadastro e enviaremos o link para o e-mail cadastrado. / 忘记邮箱？填注册CPF，重置链接发到注册邮箱。</p></>}
      {masked && <p className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-sm font-bold">✓ Link enviado para / 已发送到：{masked}</p>}
      <button disabled={cool > 0} className="w-full bg-brand text-white font-bold py-3 rounded-full disabled:opacity-50">{cool > 0 ? `Aguarde ${cool}s / 请等${cool}秒` : "Enviar link / 发送重置链接"}</button></form>}
    {token && <form className="space-y-3" onSubmit={async e => { e.preventDefault();
      const d = await fetch("/api/auth/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password: pw }) }).then(r => r.json());
      setMsg(d.ok ? "Senha alterada ✓ faça login / 密码已修改，请登录" : d.error); }}>
      <input required type="password" className={input} placeholder="Nova senha (mín. 8, letras e números) / 新密码至少8位含字母+数字" value={pw} onChange={e => setPw(e.target.value)} />
      <PasswordStrength value={pw} zh={typeof document !== "undefined" && document.cookie.includes("pm_lang=zh")} />
      <button className="w-full bg-brand text-white font-bold py-3 rounded-full">Salvar / 保存</button></form>}
    <a href="/conta" className="text-brand font-bold text-sm">← Login / 返回登录</a>
  </div>;
}

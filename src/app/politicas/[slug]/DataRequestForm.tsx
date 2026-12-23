"use client";
import { useState } from "react";
export default function DataRequestForm({ lang }: { lang: string }) {
  const zh = lang === "zh";
  const [f, setF] = useState({ type: "delete", name: "", email: "", detail: "" });
  const [msg, setMsg] = useState("");
  const input = "w-full border rounded-xl px-3 py-2 text-sm";
  return <form className="mt-8 border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
    e.preventDefault();
    const d = await (await fetch("/api/data-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) })).json();
    setMsg(d.ok ? (zh ? "申请已提交，我们将在法定时限内处理 ✓" : "Solicitação enviada. Responderemos no prazo legal ✓") : d.error);
  }}>
    <div className="font-bold">🔐 {zh ? "我的数据权利（LGPD）：查阅/更正/删除" : "Meus dados (LGPD): acesso, correção ou exclusão"}</div>
    <select className={input} value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>
      <option value="delete">{zh ? "删除我的数据" : "Excluir meus dados"}</option>
      <option value="access">{zh ? "查阅我的数据" : "Acessar meus dados"}</option>
      <option value="correct">{zh ? "更正我的数据" : "Corrigir meus dados"}</option>
    </select>
    <input className={input} placeholder={zh ? "姓名" : "Nome"} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
    <input required type="email" className={input} placeholder="E-mail" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
    <textarea className={input} rows={2} placeholder={zh ? "补充说明（可选）" : "Detalhes (opcional)"} value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} />
    <button className="bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">{zh ? "提交申请" : "Enviar solicitação"}</button>
    {msg && <p className="text-sm text-green-700">{msg}</p>}
  </form>;
}

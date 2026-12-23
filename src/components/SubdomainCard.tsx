"use client";
import { useState } from "react";
export default function SubdomainCard({ sub, main, zh, approved }: any) {
  const [v, setV] = useState(sub || ""); const [msg, setMsg] = useState("");
  const url = sub ? `https://${sub}.${main}` : "";
  const save = async () => {
    const r = await fetch("/api/agent/subdomain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subdomain: v }) });
    const d = await r.json(); setMsg(d.ok ? (zh ? "已保存，刷新生效" : "Salvo") : d.error);
    if (d.ok) setTimeout(() => location.reload(), 600);
  };
  return <section className="border rounded-3xl p-5 bg-white text-sm space-y-3">
    <div className="font-black text-base">🌐 {zh ? "免费三级域名（审核通过自动开通）" : "Subdomínio gratuito"}</div>
    {!approved && <p className="text-amber-700 font-bold">{zh ? "实名+账号审核通过后自动生成" : "Gerado após aprovação"}</p>}
    {url && <div className="flex flex-wrap items-center gap-4">
      <div>
        <a className="text-emerald-700 font-black break-all" href={url} target="_blank">{url}</a>
        <button onClick={() => { navigator.clipboard?.writeText(url); setMsg(zh ? "已复制" : "Copiado"); }}
          className="ml-3 border rounded-full px-3 py-1 font-bold">{zh ? "复制链接" : "Copiar"}</button>
        <p className="text-gray-400 mt-1">{zh ? "绑定自有域名后，此地址自动跳转到你的域名" : "Após conectar domínio próprio, redireciona automaticamente"}</p>
      </div>
      <img alt="QR" width={120} height={120} src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`} />
    </div>}
    <div className="flex flex-wrap gap-2 items-center">
      <input value={v} onChange={e => setV(e.target.value.toLowerCase())} placeholder="ana" className="border rounded-xl px-3 py-2 w-36" />
      <span className="text-gray-500">.{main}</span>
      <button onClick={save} className="bg-emerald-700 text-white font-bold rounded-full px-4 py-2">{zh ? "修改前缀" : "Alterar prefixo"}</button>
      {msg && <span className="font-bold text-emerald-700">{msg}</span>}
    </div>
  </section>;
}

"use client";
import { useState } from "react";
export default function ReviewForm({ productId, zh }: any) {
  const [f, setF] = useState({ orderCode: "", email: "", rating: 5, comment: "" }); const [msg, setMsg] = useState("");
  const submit = async () => {
    const r = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, productId }) });
    const d = await r.json(); setMsg(d.message || d.error || "");
    if (r.ok && d.status === "visible") setTimeout(() => location.reload(), 800);
  };
  const inp = "border rounded-xl px-3 py-2 text-sm w-full";
  return <div className="border rounded-2xl p-4 mt-4 bg-[#fbfaf6]">
    <div className="font-black mb-3">{zh ? "写评价（签收后）" : "Avaliar (após a entrega)"}</div>
    <div className="grid sm:grid-cols-3 gap-2">
      <input className={inp} placeholder={zh ? "订单号" : "Nº do pedido"} value={f.orderCode} onChange={e => setF({ ...f, orderCode: e.target.value })} />
      <input className={inp} placeholder="E-mail" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      <select className={inp} value={f.rating} onChange={e => setF({ ...f, rating: Number(e.target.value) })}>
        {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{"★".repeat(n)} {n}</option>)}</select>
    </div>
    <textarea className={`${inp} mt-2`} rows={3} placeholder={zh ? "说说使用感受…" : "Conte sua experiência…"} value={f.comment} onChange={e => setF({ ...f, comment: e.target.value })} />
    <button onClick={submit} className="mt-3 bg-[rgb(var(--pm-brand-mid))] text-white font-bold rounded-full px-6 py-2.5">{zh ? "提交评价" : "Enviar avaliação"}</button>
    {msg && <span className="ml-3 text-sm font-bold text-emerald-700">{msg}</span>}
  </div>;
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
export default function AbandonedList({ zh, carts }: any) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  if (!carts.length) return <p className="text-sm text-gray-500 mt-1">{zh ? "暂无弃购记录" : "Nenhum carrinho abandonado."}</p>;
  return <div className="mt-3 space-y-2">
    {msg && <p className="text-sm font-bold text-brand">{msg}</p>}
    {carts.map((c: any) => (
      <div key={c.id} className="flex flex-wrap gap-3 items-center border rounded-2xl px-4 py-3 text-sm">
        <span className="flex-1 min-w-[180px]"><b>{c.name || c.email || c.phone}</b>
          <span className="text-gray-500"> · R$ {c.subtotal.toFixed(2)} · {c.status}</span></span>
        <button className="bg-black text-white font-bold px-4 py-2 rounded-full" onClick={async () => {
          const d = await callApi("/api/agent", { action: "abandoned.remind", id: c.id });
          if (d.ok) { setMsg(d.note || (zh ? "挽回消息已发" : "Mensagem enviada")); router.refresh(); }
        }}>{zh ? "一键挽回" : "Recuperar"}</button>
      </div>))}
  </div>;
}

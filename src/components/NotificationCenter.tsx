"use client";
// BUG-005 修复：通知条目可点跳转（优先 n.link，无 link 按类型/正文推导），
// 标已读后广播事件让顶栏角标立即清零（不再等 45 秒轮询）。
import Link from "next/link";
import { useEffect, useState } from "react";
function targetOf(n: any): string | null {
  if (n.link && String(n.link).startsWith("/")) return n.link;
  const text = `${n.type || ""} ${n.titleZh || ""} ${n.bodyZh || ""}`;
  const admin = n.audience === "admin";
  if (/devol|退货|退款|reembolso/i.test(text)) return admin ? "/admin/devolucoes" : "/agent/pedidos";
  if (/identidade|实名|facial|人脸|revendedor|代理/i.test(text)) return admin ? "/admin/agentes" : "/agent/identidade";
  if (/pedido|订单|pagamento|付款|Pix/i.test(text)) return admin ? "/admin/pedidos" : "/agent/pedidos";
  if (/estoque|库存/i.test(text)) return admin ? "/admin/estoque" : "/agent/produtos";
  if (/saque|提现|comiss|佣金/i.test(text)) return admin ? "/admin/financeiro" : "/agent/carteira";
  return admin ? "/admin/alertas" : "/agent";
}
export default function NotificationCenter({ zh = true }: { zh?: boolean }) {
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const load = () => fetch("/api/backend/notifications").then(r => r.json()).then(d => { setItems(d.items || []); setUnread(d.unread || 0); });
  useEffect(() => { load(); }, []);
  const mark = async (id?: string) => {
    const r = await fetch("/api/backend/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const d = await r.json().catch(() => ({}));
    if (typeof d.unread === "number") setUnread(d.unread);
    window.dispatchEvent(new CustomEvent("pm-notifications-read", { detail: { unread: d.unread } }));
    load();
  };
  return <div className="space-y-4">
    <div className="flex items-center gap-3"><h1 className="text-2xl font-black">{zh ? "通知中心" : "Notificações"}{unread > 0 && <span className="ml-2 align-middle bg-black text-white text-xs rounded-full px-2 py-0.5">{unread}</span>}</h1>
      <button onClick={() => mark()} className="ml-auto bg-black text-white font-bold rounded-full px-4 py-2 text-sm">{zh ? "全部标为已读" : "Marcar todas como lidas"}</button></div>
    {items.length === 0 && <div className="border rounded-2xl p-8 bg-white text-center text-gray-400">{zh ? "暂无通知" : "Sem notificações"}</div>}
    {items.map(n => { const href = targetOf(n); return <div key={n.id} className={`border rounded-2xl p-4 bg-white flex gap-3 ${n.read ? "opacity-60" : "border-neutral-400 shadow"}`}>
      <Link href={href || "#"} onClick={() => { if (!n.read) mark(n.id); }} className="flex-1 min-w-0 cursor-pointer">
        <div className="font-black">{zh ? n.titleZh : n.titlePt}</div>
        <div className="text-sm text-gray-500 mt-1">{zh ? n.bodyZh : n.bodyPt}</div>
        <div className="text-xs text-gray-400 mt-1">{new Date(n.createdAt).toLocaleString("pt-BR")} · <span className="font-bold text-black">{zh ? "点击查看 ›" : "Abrir ›"}</span></div>
      </Link>
      {!n.read && <button onClick={() => mark(n.id)} className="self-start text-sm font-bold border border-neutral-300 rounded-full px-3 py-1">{zh ? "已读" : "Lida"}</button>}
    </div>; })}
  </div>;
}

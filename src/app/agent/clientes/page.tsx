import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl, parseJson } from "@/lib/utils";
import { ActionBtn } from "@/components/AdminUI";
import { CustomerForm } from "@/components/AgentTools";
export const dynamic = "force-dynamic";
export default async function AgentCustomers() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const customers = await db.agentCustomer.findMany({ where: { agentId: agent.id }, orderBy: { totalSpent: "desc" } });
  const now = Date.now();
  const followUps = customers.filter(c => c.nextFollowUpAt && new Date(c.nextFollowUpAt).getTime() <= now + 3 * 864e5);
  const repurchase = customers.filter(c => c.lastOrderAt && now - new Date(c.lastOrderAt).getTime() > 30 * 864e5 && c.orderCount > 0);
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-black">{zh ? "客户管理 CRM" : "Clientes (CRM)"}</h1>
      <p className="text-sm text-gray-500 mt-1">{zh ? "从你的店铺下单的顾客自动沉淀到这里，可打标签、记备注、设复购提醒。" : "Clientes da sua loja entram automaticamente; organize com tags e lembretes."}</p></div>
      {(followUps.length > 0 || repurchase.length > 0) && (
        <div className="border border-amber-200 bg-amber-50 rounded-2xl p-4 text-sm space-y-1">
          <b>🔔 {zh ? "待跟进提醒" : "Lembretes"}</b>
          {followUps.map(c => <div key={c.id}>{c.name || c.email} · {zh ? "跟进日" : "retorno"} {c.nextFollowUpAt && new Date(c.nextFollowUpAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}</div>)}
          {repurchase.map(c => <div key={c.id}>{c.name || c.email} · {zh ? "超过30天未复购，发个优惠券唤醒吧" : "há +30 dias sem comprar — envie um cupom!"}</div>)}
        </div>)}
      <CustomerForm zh={zh} />
      <div className="grid sm:grid-cols-2 gap-3">{customers.map(c => (
        <div key={c.id} className="border rounded-2xl p-4 bg-white text-sm space-y-1">
          <div className="flex justify-between gap-2"><b>{c.name || "-"}</b><span className="font-black text-brand">{brl(c.totalSpent)}</span></div>
          <div className="text-gray-500 break-all">{c.email}{c.phone ? ` · ${c.phone}` : ""}</div>
          <div className="text-gray-500">{zh ? "订单" : "Pedidos"} {c.orderCount} · {zh ? "最近下单" : "última compra"} {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR") : "-"}</div>
          <div className="flex flex-wrap gap-1">{parseJson(c.tagsJson).map((t: string) => <span key={t} className="bg-cream rounded-full px-2 py-0.5 text-xs">{t}</span>)}</div>
          {c.note && <div className="text-gray-500">{c.note}</div>}
          <div className="flex gap-2 pt-1">
            {c.phone && <a className="border rounded-full px-3 py-1" target="_blank" rel="noreferrer" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`}>WhatsApp</a>}
            <ActionBtn url="/api/agent" body={{ action: "customer.delete", id: c.id }} label={zh ? "删除" : "Excluir"} confirmText="?" />
          </div>
        </div>))}
        {customers.length === 0 && <p className="text-gray-400 text-sm">{zh ? "暂无客户，分享店铺链接出单后自动出现。" : "Sem clientes ainda."}</p>}
      </div>
    </div>
  );
}

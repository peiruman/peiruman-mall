import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import { CopyBtn } from "@/components/AdminUI";
export const dynamic = "force-dynamic";
export default async function AgentTeam() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  if (!agent.inviteCode) await db.agentProfile.update({ where: { id: agent.id }, data: { inviteCode: `PM-${agent.id.slice(0, 6).toUpperCase()}` } });
  const inviteCode = agent.inviteCode || `PM-${agent.id.slice(0, 6).toUpperCase()}`;
  const [team, cfg, teamComms] = await Promise.all([
    db.agentProfile.findMany({ where: { invitedById: agent.id }, orderBy: { createdAt: "desc" } }),
    db.agentLevelConfig.findUnique({ where: { level: agent.level } }),
    db.commission.findMany({ where: { agentId: agent.id, type: "team" }, orderBy: { createdAt: "desc" }, take: 50 })]);
  const site = process.env.NEXT_PUBLIC_SITE_URL || "";
  const inviteLink = `${site}/conta?tab=register&role=agent&invite=${inviteCode}`;
  const teamOrders = await db.order.findMany({ where: { agentSlug: { in: team.map(t => t.slug) }, status: { in: ["paid", "shipped", "delivered"] } } });
  const salesBy = (slug: string) => teamOrders.filter(o => o.agentSlug === slug).reduce((s, o) => s + o.total, 0);
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-black">{zh ? "团队招募" : "Minha equipe"}</h1>
      <p className="text-sm text-gray-500 mt-1">{zh ? `邀请朋友成为代理，他们出单你拿团队佣金（当前等级 ${cfg ? (cfg.teamRate * 100).toFixed(0) : 3}%）。` : `Convide revendedores e ganhe comissão de equipe (${cfg ? (cfg.teamRate * 100).toFixed(0) : 3}%).`}</p></div>
      <div className="border rounded-2xl p-4 bg-cream text-sm space-y-2">
        <div>{zh ? "我的邀请码" : "Meu código"}: <b className="text-lg">{inviteCode}</b></div>
        <div className="flex flex-wrap gap-2 items-center"><span className="break-all flex-1">{inviteLink}</span>
          <CopyBtn text={inviteLink} label={zh ? "复制邀请链接" : "Copiar convite"} />
          <a className="border rounded-full px-3 py-1 bg-white" target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent((zh ? "和我一起在 PEIRUMAN 零库存卖货赚佣金：" : "Venda sem estoque na PEIRUMAN comigo: ") + inviteLink)}`}>WhatsApp {zh ? "邀请" : "convidar"}</a></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[[zh ? "团队成员" : "Membros", team.length], [zh ? "团队销售额" : "Vendas da equipe", brl(teamOrders.reduce((s, o) => s + o.total, 0))],
          [zh ? "团队佣金" : "Comissão de equipe", brl(teamComms.filter(c => c.status !== "reversed").reduce((s, c) => s + c.amount, 0))]].map(([k, v]) => (
          <div key={k as string} className="border rounded-2xl p-4 bg-white"><div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-brand">{v}</div></div>))}
      </div>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">{zh ? "团队成员业绩" : "Desempenho da equipe"}</h2>
        <div className="space-y-2 text-sm">{team.map(t => (
          <div key={t.id} className="flex flex-wrap gap-2 justify-between border-b last:border-0 py-2">
            <span><b>{t.storeName}</b> <span className="text-gray-400">/loja/{t.slug} · {t.level} · {t.status}</span></span>
            <span>{zh ? "销售额" : "Vendas"} <b>{brl(salesBy(t.slug))}</b></span>
          </div>))}
          {team.length === 0 && <p className="text-gray-400">{zh ? "暂无成员，分享邀请链接开始招募。" : "Nenhum membro ainda."}</p>}
        </div>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">{zh ? "团队佣金明细" : "Comissões de equipe"}</h2>
        <div className="space-y-1 text-sm">{teamComms.map(c => (
          <div key={c.id} className="flex justify-between border-b last:border-0 py-1">
            <span>{c.note || "-"} · {new Date(c.createdAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}</span>
            <span><b>{brl(c.amount)}</b> · {c.status}</span></div>))}
          {teamComms.length === 0 && <p className="text-gray-400">{zh ? "暂无" : "Nenhuma"}</p>}
        </div>
      </section>
    </div>
  );
}

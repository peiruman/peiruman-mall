import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { channelStatus } from "@/lib/marketing";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import SharePack from "../../admin/marketing/SharePack";
import { ShareChannels } from "@/components/AgentTools";
import { ChannelBinding, TaskChecklist } from "@/components/AgentOnboarding";
import AiPromo from "../materiais/AiPromo";
import { CHANNELS, channelLabel } from "@/lib/pricing";
import { brl } from "@/lib/utils";
export const dynamic = "force-dynamic";
export default async function AgentMarketing() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [clicks, channelOrders] = await Promise.all([
    db.linkClick.findMany({ where: { agentSlug: agent.slug } }),
    db.order.findMany({ where: { agentSlug: agent.slug, status: { in: ["paid", "shipped", "delivered"] } } })]);
  const today = new Date().toISOString().slice(0, 10);
  const [channels, schedules, products, myChannels, progress, daily] = await Promise.all([
    channelStatus(),
    db.contentSchedule.findMany({ where: { OR: [{ agentSlug: agent.slug }, { agentSlug: null }] }, orderBy: { scheduledAt: "asc" }, take: 50 }),
    db.product.findMany({ where: { active: true }, select: { id: true, nameZh: true, namePt: true } }),
    db.agentChannel.findMany({ where: { agentId: agent.id } }),
    db.agentTaskProgress.findMany({ where: { agentId: agent.id } }),
    db.material.findFirst({ where: { dailyPick: true }, orderBy: { createdAt: "desc" } })]);
  const bound = new Set(myChannels.map((c) => c.channel));
  const tasks = [
    { key: "daily-share", date: today, href: "#daily", title: zh ? "转发每日推品" : "Compartilhe o destaque do dia", desc: daily ? (zh ? daily.titleZh : daily.titlePt) : (zh ? "复制素材文案发到任意渠道" : "Copie e poste em um canal") },
    { key: "daily-whatsapp", date: today, title: zh ? "WhatsApp 发店铺链接" : "Envie sua loja no WhatsApp", desc: zh ? "发给老客户、群聊或状态，链接自动统计来源。" : "Clientes, grupos ou status, com rastreio." },
    { key: "daily-short-video", date: today, href: "/agent/materiais", title: zh ? "发一条短视频/图文" : "Poste um vídeo curto", desc: zh ? "用 AI 文案 + 素材中心视频，发 TikTok 或 Instagram。" : "Use IA + materiais no TikTok ou Instagram." },
    { key: "bind-channel", date: "onboarding", autoDone: bound.size > 0, title: zh ? "绑定推广账号" : "Conecte suas contas", desc: zh ? "五渠道至少绑一个，方便顾客找到你。" : "Conecte pelo menos um canal." },
  ];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black">{zh ? "推广中心：不会推广照着做" : "Divulgação passo a passo"}</h1>
        <p className="text-sm text-gray-500 mt-1">{zh ? "绑账号 → 转发每日推品 → AI 写文案 → 排期发布 → 看渠道数据。五渠道：WhatsApp / Instagram / Facebook / TikTok / Google。" : "Conecte contas, compartilhe o destaque, use IA, agende e acompanhe resultados."}</p>
        {agent.identityStatus !== "approved" && <p className="mt-3 bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-2xl p-3 text-sm font-bold">{zh ? "实名未通过：可以先绑账号和准备素材，公开推广与发布排期需审核通过。" : "Identidade pendente: prepare materiais; publicação libera após aprovação."}</p>}
      </div>
      <TaskChecklist zh={zh} tasks={tasks} completed={progress.map((x) => `${x.taskKey}:${x.taskDate}`)} />
      <ChannelBinding zh={zh} channels={JSON.parse(JSON.stringify(myChannels))} />
      {daily && <section id="daily" className="border rounded-3xl p-5 bg-cream">
        <div className="text-xs font-black tracking-widest text-brand">{zh ? "每日推品 · 一键转发" : "DESTAQUE DO DIA"}</div>
        <h2 className="font-black text-lg mt-1">{zh ? daily.titleZh : daily.titlePt}</h2>
        <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{zh ? daily.contentZh : daily.contentPt}</p>
      </section>}
      <AiPromo products={sanitizeForAgent(products, agent.level)} zh={zh} />
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-3">{zh ? "渠道状态" : "Canais"}</div>
        <div className="space-y-2">{channels.map(c => (
          <div key={c.id} className="flex justify-between text-sm border-b pb-2 last:border-0">
            <span><b>{c.name}</b> · {c.desc}{bound.has(c.id) ? (zh ? " · 我的账号已绑定" : " · minha conta conectada") : ""}</span>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${c.configured ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>{c.configured ? (zh ? "已配置" : "Conectado") : (zh ? "演示模式" : "Demo")}</span>
          </div>))}</div>
      </section>
      <ShareChannels zh={zh} slug={agent.slug} storeName={agent.storeName} />
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-2">{zh ? "推广链接点击 / 转化统计" : "Cliques e conversão por canal"}</div>
        <div className="space-y-1 text-sm">{CHANNELS.map(ch => {
          const c = clicks.filter(x => x.channel === ch).length;
          const o = channelOrders.filter(x => (x.channel || "direct") === ch);
          return <div key={ch} className="flex justify-between border-b last:border-0 py-1">
            <span>{channelLabel(ch, zh)}</span>
            <span className="text-gray-500">{zh ? "点击" : "cliques"} {c} · {zh ? "订单" : "pedidos"} {o.length} · {zh ? "转化" : "conv."} {c ? ((o.length / c) * 100).toFixed(1) : "0.0"}% · <b className="text-brand">{brl(o.reduce((s, x) => s + x.total, 0))}</b></span></div>;
        })}</div>
      </section>
      <SharePack products={sanitizeForAgent(products, agent.level)} />
      <section className="space-y-3">
        <h2 className="font-black">{zh ? "我的内容日历" : "Meu calendário de conteúdo"}</h2>
        <SimpleForm title={zh ? "新增排期" : "Novo agendamento"} action="schedule.create" url="/api/marketing" fields={[
          { key: "title", label: zh ? "标题" : "Título" },
          { key: "channel", label: zh ? "渠道" : "Canal", type: "select", options: ["whatsapp", "instagram", "facebook", "tiktok", "google"] },
          { key: "scheduledAt", label: zh ? "发布时间" : "Data/hora", type: "datetime-local" },
          { key: "contentPt", label: zh ? "文案（葡语）" : "Texto", type: "textarea" }]} />
        {schedules.map(s => (
          <div key={s.id} className="border rounded-2xl p-4 bg-white text-sm flex flex-wrap gap-3 items-center">
            <span className="flex-1"><b>{s.title}</b> · {s.channel} · {new Date(s.scheduledAt).toLocaleString("pt-BR")} · {s.status}</span>
            {s.status === "planned" && <ActionBtn url="/api/marketing" body={{ action: "schedule.update", id: s.id, status: "published" }} label={zh ? "标记已发布" : "Publicado"} />}
            <ActionBtn url="/api/marketing" body={{ action: "schedule.delete", id: s.id }} label={zh ? "删除" : "Excluir"} confirmText="?" />
          </div>))}
      </section>
    </div>
  );
}

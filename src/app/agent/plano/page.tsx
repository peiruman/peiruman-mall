import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { agentPlanState, aiUsageThisMonth } from "@/lib/agentPlan";
import PlanCompare from "@/components/PlanCompare";
import AbandonedList from "./AbandonedList";
export const dynamic = "force-dynamic";
// 代理付费版页：套餐对比/开通 + 弃购挽回（付费功能）
export default async function AgentPlanPage() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const state = await agentPlanState(agent);
  const used = await aiUsageThisMonth(agent.id);
  const carts = state.paid ? await db.abandonedCart.findMany({
    where: { agentSlug: agent.slug, status: { in: ["open", "reminded"] } },
    orderBy: { updatedAt: "desc" }, take: 50 }) : [];
  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-black">{zh ? "付费版" : "Plano Pro"}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {zh ? `本月 AI 已用 ${used} 次` : `IA usada este mês: ${used}x`}
          {state.enabled ? (zh ? ` / ${state.paid ? state.paidAiQuota : state.freeAiQuota} 次` : ` / ${state.paid ? state.paidAiQuota : state.freeAiQuota}x`) : (zh ? "（不限次）" : " (ilimitado)")}
        </p>
      </div>
      <PlanCompare zh={zh} state={JSON.parse(JSON.stringify(state))} isAgent />
      <section className="border rounded-3xl p-6 bg-white">
        <div className="font-black text-lg">{zh ? "弃购挽回" : "Recuperação de carrinho"}</div>
        {state.paid
          ? <AbandonedList zh={zh} carts={JSON.parse(JSON.stringify(carts))} />
          : <p className="text-sm text-gray-500 mt-1">{zh ? "付费版功能：开通后可对自己店铺的弃购客户一键发邮件/WhatsApp 挽回。" : "Recurso Pro: recupere carrinhos da sua loja por e-mail/WhatsApp."}</p>}
      </section>
    </div>);
}

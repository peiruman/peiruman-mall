// 代理付费版（工具月费）：后台开关 agentPaidPlanEnabled 默认关。
// 关闭时全部代理全功能（前期免费招代理做量）；开启后分免费/付费版，
// 付费解锁：绑自有域名、全模板、AI次数、优惠券/促销/弃购挽回、高佣金档、快提现。
// 收费是工具/服务月费，不是加盟费/拉人头（合规红线见 README）。
import { db, getSettings } from "./db";
import { STORE_TEMPLATES } from "./templates";

export const FREE_TEMPLATE_IDS = STORE_TEMPLATES.slice(0, 3).map(t => t.id); // 免费版可用前3套模板

export async function planSettings() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const num = (k: string, d: number) => { const n = parseFloat(s[k] || ""); return isNaN(n) ? d : n; };
  return {
    enabled: s.agentPaidPlanEnabled === "1", // 默认关
    price: Math.max(0, num("agentPaidPlanPrice", 49)), // 月费 BRL
    commissionBonus: Math.min(0.2, Math.max(0, num("agentPaidCommissionBonus", 0.02))), // 付费版佣金加成（0.02=+2个百分点）
    freeAiQuota: Math.max(0, Math.floor(num("agentFreeAiQuota", 5))), // 免费版 AI 生成次数/月
    paidAiQuota: Math.max(0, Math.floor(num("agentPaidAiQuota", 100))), // 付费版 AI 次数/月
    paidWithdrawWaitDays: Math.max(0, num("agentPaidWithdrawWaitDays", 2)), // 付费版佣金等待天数（快提现，免费版用 commissionWaitDays 默认7）
  };
}
export type PlanSettings = Awaited<ReturnType<typeof planSettings>>;

// 是否享有付费权益：开关关闭=人人全功能；开启=plan=paid 且未到期
export function hasPaidBenefits(agent: any, cfg: PlanSettings, now = new Date()): boolean {
  if (!cfg.enabled) return true;
  return agent?.plan === "paid" && (!agent.planExpiresAt || new Date(agent.planExpiresAt) > now);
}
export async function agentPlanState(agent: any) {
  const cfg = await planSettings();
  const paid = hasPaidBenefits(agent, cfg);
  return { ...cfg, paid, plan: cfg.enabled ? (paid ? "paid" : "free") : "all",
    expiresAt: agent?.planExpiresAt || null, freeTemplateIds: FREE_TEMPLATE_IDS };
}
// 功能门禁：返回错误文案（中葡）或 null=放行
export async function paidGate(agent: any, featurePt: string, featureZh: string): Promise<string | null> {
  const cfg = await planSettings();
  if (hasPaidBenefits(agent, cfg)) return null;
  return `${featurePt} é recurso do plano pago (R$ ${cfg.price.toFixed(2)}/mês). Ative em Plano. / ${featureZh}是付费版功能（R$ ${cfg.price.toFixed(2)}/月），到「付费版」页开通。`;
}
// AI 次数：按自然月统计 AiVideoJob（视频+作图都记 job）
export async function aiUsageThisMonth(agentId: string): Promise<number> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  return db.aiVideoJob.count({ where: { agentId, createdAt: { gte: from } } });
}
export async function aiQuotaGate(agent: any): Promise<string | null> {
  const cfg = await planSettings();
  if (!cfg.enabled) return null; // 开关关：不限次
  const quota = hasPaidBenefits(agent, cfg) ? cfg.paidAiQuota : cfg.freeAiQuota;
  const used = await aiUsageThisMonth(agent.id);
  if (used >= quota)
    return `Limite de IA do mês atingido (${used}/${quota}). ${hasPaidBenefits(agent, cfg) ? "Renova no próximo mês." : `Plano pago libera ${cfg.paidAiQuota}/mês.`} / 本月 AI 次数已用完（${used}/${quota}）${hasPaidBenefits(agent, cfg) ? "，下月重置。" : `，付费版每月 ${cfg.paidAiQuota} 次。`}`;
  return null;
}

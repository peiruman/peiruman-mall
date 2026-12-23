// 运营规则配置（系统设置可调）：维护开关 / 佣金等待期 / 提现限额 / 折扣上限
import { db, getSettings } from "./db";
import { pixDiscountPercentFromSettings } from "./pixDiscount";

export async function ruleSettings() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const num = (k: string, d: number) => { const n = parseFloat(s[k] || ""); return isNaN(n) ? d : n; };
  return {
    pauseOrders: s.pauseOrders === "1",
    pauseRegister: s.pauseRegister === "1",
    maintenanceNoticePt: s.maintenanceNoticePt || "Estamos em manutenção programada. Voltamos já!",
    maintenanceNoticeZh: s.maintenanceNoticeZh || "系统维护中，暂停下单/注册，已有订单可正常查询与售后。",
    commissionWaitDays: Math.max(0, num("commissionWaitDays", 7)), // 签收后等待天数（退货期）
    withdrawMin: Math.max(0, num("withdrawMin", 10)),
    withdrawDailyLimit: Math.max(0, num("withdrawDailyLimit", 5000)),
    maxDiscountRate: Math.min(0.95, Math.max(0, num("maxDiscountRate", 0.6))), // 总折扣上限（占商品小计）
    pixDiscountPercent: pixDiscountPercentFromSettings(s), // Pix 折扣百分比（默认10，0=关闭）
    agreementVersion: s.agreementVersion || "2026-12-18",
  };
}
// 佣金成熟：签收+等待期到期后 pending→available（钱包/提现/财务打开时懒触发）
export async function promoteMatureCommissions() {
  const now = new Date();
  const due = await db.commission.findMany({
    where: { status: "pending", availableAt: { not: null, lte: now } }, select: { id: true, orderId: true } });
  let promoted = 0;
  for (const c of due) {
    const order = await db.order.findUnique({ where: { id: c.orderId }, select: { status: true, fundsFrozen: true } });
    if (!order || order.status !== "delivered" || order.fundsFrozen) continue; // 未签收/冻结中不放行
    const r = await db.commission.updateMany({ where: { id: c.id, status: "pending" }, data: { status: "available" } });
    promoted += r.count;
  }
  return { promoted };
}
// 订单签收时给佣金定可提现时间
export async function scheduleCommissionAvailability(orderId: string, deliveredAt: Date) {
  const { commissionWaitDays } = await ruleSettings();
  const { planSettings, hasPaidBenefits } = await import("./agentPlan");
  const cfg = await planSettings();
  // 付费版快提现：等待天数更短（开关关时人人按 commissionWaitDays）
  const comms = await db.commission.findMany({ where: { orderId, status: { in: ["pending", "frozen"] } },
    include: { agent: true } });
  let availableAt = new Date(deliveredAt.getTime() + commissionWaitDays * 864e5);
  for (const c of comms) {
    const wait = cfg.enabled && hasPaidBenefits(c.agent, cfg) ? cfg.paidWithdrawWaitDays : commissionWaitDays;
    const at = new Date(deliveredAt.getTime() + wait * 864e5);
    if (at < availableAt) availableAt = at;
    await db.commission.update({ where: { id: c.id }, data: { availableAt: at } });
  }
  await promoteMatureCommissions();
  return availableAt;
}

// 资金规则（迁移自旧系统已测逻辑）：退款冻结 / 退款自动扣佣金（含团队）/ 已提现追偿负余额
// 安全：冻结/解冻/扣佣全部条件抢占 + 按 ref 幂等，重复调用/并发调用不重复记流水、不重复扣佣。
import { db } from "./db";
import { round2, mulRate, subMoney, sumMoney } from "./money";

// 未确认收货申请退款：立即冻结订单资金（代理佣金冻结不可提现，商家待结算冻结）
export async function freezeOrderFunds(orderId: string, ref: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) return { frozen: 0 };
  // 原子抢占冻结权：已冻结直接返回，防并发重复冻结流水
  const claimed = await db.order.updateMany({ where: { id: orderId, fundsFrozen: false },
    data: { fundsFrozen: true, frozenAmount: order.total } });
  if (!claimed.count) return { frozen: 0, orderFrozen: order.frozenAmount || order.total, already: true };
  const comms = await db.commission.findMany({ where: { orderId, status: { in: ["pending", "available"] } } });
  let frozen = 0;
  for (const c of comms) {
    const r = await db.commission.updateMany({ where: { id: c.id, status: c.status },
      data: { status: "frozen", frozenFrom: c.status } });
    if (!r.count) continue;
    const freezeCycle = await db.agentWalletTx.count({ where: { agentId: c.agentId, type: "freeze", ref } });
    await db.agentWalletTx.create({ data: { agentId: c.agentId, amount: -round2(c.amount), type: "freeze", ref,
      idempotencyKey: `freeze:${ref}:${c.id}:${freezeCycle}`,
      note: `退款申请冻结佣金（订单 ${order.code}）` } });
    frozen = sumMoney([frozen, c.amount]);
  }
  return { frozen: round2(frozen), orderFrozen: order.total };
}
// 解冻：申请驳回/撤销/退款完成后恢复冻结前状态（自购冻结佣金不解冻，须商家在风控处理）
export async function unfreezeOrderFunds(orderId: string, ref: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) return;
  const comms = await db.commission.findMany({ where: { orderId, status: "frozen" } });
  for (const c of comms) {
    if ((c.note || "").includes("self_purchase")) continue; // 自购佣金保持冻结
    const r = await db.commission.updateMany({ where: { id: c.id, status: "frozen" },
      data: { status: c.frozenFrom || "pending", frozenFrom: null } });
    if (!r.count) continue;
    const unfreezeCycle = await db.agentWalletTx.count({ where: { agentId: c.agentId, type: "unfreeze", ref } });
    await db.agentWalletTx.create({ data: { agentId: c.agentId, amount: round2(c.amount), type: "unfreeze", ref,
      idempotencyKey: `unfreeze:${ref}:${c.id}:${unfreezeCycle}`,
      note: `资金解冻（订单 ${order.code}）` } });
  }
  await db.order.updateMany({ where: { id: orderId, fundsFrozen: true },
    data: { fundsFrozen: false, frozenAmount: 0 } });
}
// 退款自动扣佣金（含团队佣金，按退款比例）；已提现记负余额追偿，钱包流水记录。
// 幂等：同一 ref（退货单号/订单号）已扣过直接返回已扣结果，事务内复查防并发双扣。
export async function deductCommissionOnRefund(orderId: string, refundAmount: number, ref: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) return { deducted: 0, debt: 0 };
  const base = order.subtotal > 0 ? order.subtotal : order.total;
  const ratio = base > 0 ? Math.min(1, refundAmount / base) : 1; // 按商品小计比例扣佣（运费/Pix折扣不稀释）
  return db.$transaction(async (tx) => {
    const done = await tx.agentWalletTx.findFirst({
      where: { ref, type: { in: ["refund_deduct", "recovery_debt"] } } });
    if (done) {
      const agg = await tx.agentWalletTx.aggregate({ where: { ref, type: { in: ["refund_deduct", "recovery_debt"] } }, _sum: { amount: true } });
      const debtAgg = await tx.agentWalletTx.aggregate({ where: { ref, type: "recovery_debt" }, _sum: { amount: true } });
      return { deducted: round2(-(agg._sum.amount || 0)), debt: round2(-(debtAgg._sum.amount || 0)), already: true };
    }
    const comms = await tx.commission.findMany({ where: { orderId, status: { in: ["pending", "available", "frozen", "withdrawn"] } } });
    let deducted = 0, debt = 0;
    for (const c of comms) {
      if (c.amount <= 0) continue;
      const cut = mulRate(c.amount, ratio); // 整数分比例扣佣
      if (cut <= 0) continue;
      if (c.status === "withdrawn") {
        // 已提现：记负余额追偿（available 负数，提现自动被余额校验拦截，后续佣金先抵扣）
        await tx.commission.create({ data: { agentId: c.agentId, orderId, amount: -cut, type: "recovery",
          status: "available", idempotencyKey: `recovery:${ref}:${c.id}`,
          note: `退款追偿 ${ref}（佣金已提现）` } });
        await tx.agentWalletTx.create({ data: { agentId: c.agentId, amount: -cut, type: "recovery_debt", ref,
          idempotencyKey: `recovery_debt:${ref}:${c.id}`,
          note: `退款扣佣追偿（订单 ${order.code}，佣金已提现记负余额）` } });
        debt = sumMoney([debt, cut]);
      } else {
        const remain = subMoney(c.amount, cut);
        const r = await tx.commission.updateMany({ where: { id: c.id, status: c.status, amount: c.amount }, data: remain <= 0
          ? { amount: 0, status: "reversed", frozenFrom: null }
          : { amount: remain,
              // 自购冻结佣金扣佣后剩余仍冻结，不因退款解冻
              status: (c.note || "").includes("self_purchase") ? "frozen"
                : c.status === "frozen" ? (c.frozenFrom || "pending") : c.status,
              frozenFrom: (c.note || "").includes("self_purchase") ? (c.frozenFrom || "pending") : null } });
        if (!r.count) continue;
        await tx.agentWalletTx.create({ data: { agentId: c.agentId, amount: -cut, type: "refund_deduct", ref,
          idempotencyKey: `refund_deduct:${ref}:${c.id}`,
          note: `退款自动扣佣金（订单 ${order.code}）` } });
      }
      deducted = sumMoney([deducted, cut]);
    }
    await tx.order.update({ where: { id: orderId }, data: { fundsFrozen: false, frozenAmount: 0 } });
    return { deducted: round2(deducted), debt: round2(debt) };
  });
}

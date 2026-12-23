// 主动查单同步：webhook 未达/签名校验失败时，订单列表/详情/成功页轮询直接向
// Mercado Pago 查 Orders 状态，到账即同步已付款，不再干等回调。
import { db } from "./db";
import { fetchPaymentStatus } from "./payment";
import { maybeAutoIssue, cancelInvoicesForRefund } from "./invoice";
import { reviveExpiredOrder, isExpiredRevivable } from "./reservations";
import { notifyCustomer } from "./notify";

type OrderLike = {
  id: string; code: string; status: string; paymentStatus: string;
  paymentId: string | null; paymentMethod: string; total: number;
  latePaymentStatus?: string;
};

// MP 退款/拒付（refunded/charged_back）处理：冻结佣金 + 订单标记 + 通知商家，幂等。
// webhook 查单确认后调用；已标记 refunded 的订单不重复处理。
export async function handleReversedPayment(order: OrderLike, pay: any, source: string) {
  const state = String(pay?.status || "");
  if (state !== "refunded" && state !== "charged_back") return { reversed: false };
  if (pay.external_reference && String(pay.external_reference) !== order.code) {
    console.error(`[MP sync:${source}] 退款/拒付外部引用不匹配 order=${order.code} ref=${pay.external_reference}，拒绝处理`);
    return { reversed: false, detail: "ref_mismatch" };
  }
  const claimed = await db.order.updateMany({
    where: { id: order.id, paymentStatus: { not: "refunded" } },
    data: { paymentStatus: "refunded", fundsFrozen: true, frozenAmount: order.total,
      refundStatus: state, refundedAt: new Date(),
      refundId: pay?.transactions?.refunds?.[0]?.id ? String(pay.transactions.refunds[0].id) : undefined,
      ...(order.status !== "cancelled" ? { status: "refunded" } : {}) } });
  if (!claimed.count) return { reversed: true, already: true };
  const comms = await db.commission.findMany({ where: { orderId: order.id, status: { in: ["pending", "available"] } } });
  for (const c of comms) {
    const r = await db.commission.updateMany({ where: { id: c.id, status: c.status },
      data: { status: "frozen", frozenFrom: c.status } });
    if (r.count) {
      const freezeCycle = await db.agentWalletTx.count({ where: { agentId: c.agentId, type: "freeze", ref: order.code } });
      await db.agentWalletTx.create({ data: { agentId: c.agentId, amount: -c.amount,
        type: "freeze", ref: order.code, idempotencyKey: `freeze:${order.code}:${c.id}:${freezeCycle}`,
        note: `MP ${state} 冻结佣金（订单 ${order.code}）` } }).catch(() => {});
    }
  }
  await db.notification.create({ data: { audience: "admin",
    titlePt: `Pagamento ${state} ${order.code}`, titleZh: `MP ${state === "charged_back" ? "拒付" : "退款"} ${order.code}`,
    bodyPt: `Pedido marcado como reembolsado e comissões congeladas. Confira no Mercado Pago antes de enviar/reembolsar de novo.`,
    bodyZh: `订单已标记退款、代理佣金已冻结。请先在 Mercado Pago 核对，不要重复退款/发货。` } }).catch(() => {});
  console.error(`[MP sync:${source}] ⚠️ order=${order.code} MP状态=${state} 已冻结佣金并标记退款`);
  // 退款联动：已开票自动取消 NF-e（24h内），失败/超窗订单页红色提示+通知
  const invoiceCancel = await cancelInvoicesForRefund(order.id,
    { reason: `Pagamento ${state} / MP ${state === "charged_back" ? "拒付" : "退款"}，取消 NF-e`, fullRefund: true }).catch(() => null);
  return { reversed: true, invoiceCancel };
}

// 同一支付短时间内不重复查 MP（成功页/详情页 3 秒轮询，多端并发也只查一次）
const lastCheck = new Map<string, number>();
const THROTTLE_MS = 2500;

export async function syncOrderPayment(order: OrderLike, opts: {
  source: string; force?: boolean; payment?: any; paymentId?: string;
}): Promise<{ checked: boolean; paid: boolean; mpStatus?: string; detail?: string }> {
  const paymentId = opts.paymentId || order.paymentId || "";
  if (!paymentId || paymentId.startsWith("DEMO-") || paymentId.startsWith("CLAIM-"))
    return { checked: false, paid: order.paymentStatus === "paid" };
  if (order.paymentStatus === "paid") return { checked: false, paid: true };
  // 已发货/签收但 paymentStatus 异常未同步的也补；已退款不查
  if (order.status === "refunded") return { checked: false, paid: false };

  if (!opts.payment && !opts.force) {
    const last = lastCheck.get(paymentId) || 0;
    if (Date.now() - last < THROTTLE_MS) return { checked: false, paid: false, detail: "throttled" };
    lastCheck.set(paymentId, Date.now());
  }

  const pay = opts.payment || await fetchPaymentStatus(paymentId);
  if (!pay) {
    console.error(`[MP sync:${opts.source}] 查单无结果 order=${order.code} payment=${paymentId}（webhook/查单都未确认，订单保持待付款）`);
    return { checked: true, paid: false, detail: "fetch_failed" };
  }
  const mpStatus = `${pay.mpStatus || pay.status || "?"}${pay.mpStatusDetail ? "/" + pay.mpStatusDetail : ""}` +
    (pay.txStatus ? ` tx=${pay.txStatus}${pay.txStatusDetail ? "/" + pay.txStatusDetail : ""}` : "");
  if (pay.status === "partially_refunded") {
    console.error(`[MP sync:${opts.source}] order=${order.code} MP部分退款，不标记全额已退款，请后台核对退货单`);
    return { checked: true, paid: order.paymentStatus === "paid", mpStatus, detail: "partially_refunded" };
  }
  if (pay.status === "refunded" || pay.status === "charged_back") {
    const r = await handleReversedPayment(order, pay, opts.source);
    return { checked: true, paid: false, mpStatus, detail: r.reversed ? pay.status : r.detail };
  }
  if (pay.status !== "approved") {
    console.info(`[MP sync:${opts.source}] order=${order.code} payment=${paymentId} MP状态=${mpStatus} 未到账`);
    return { checked: true, paid: false, mpStatus };
  }
  // 到账校验：外部引用与金额必须对得上，防串单/伪造回调触发
  if (pay.external_reference && String(pay.external_reference) !== order.code) {
    console.error(`[MP sync:${opts.source}] 外部引用不匹配 order=${order.code} ref=${pay.external_reference} payment=${paymentId}，拒绝同步`);
    return { checked: true, paid: false, mpStatus, detail: "ref_mismatch" };
  }
  const amount = Number(pay.transaction_amount);
  if (amount > 0 && Math.abs(amount - order.total) > 0.01) {
    console.error(`[MP sync:${opts.source}] 金额不匹配 order=${order.code} 订单=${order.total} MP=${amount} payment=${paymentId}，拒绝同步待人工核对`);
    return { checked: true, paid: false, mpStatus, detail: "amount_mismatch" };
  }

  // 超时已释放库存后才确认到账：先尝试重新预留库存，成功则正常履约，售罄转人工退款
  let current = order;
  if (isExpiredRevivable(order)) {
    const revived = await reviveExpiredOrder(order.id, order.paymentMethod || "pix");
    if (!revived.ok) {
      await markLatePayment(order, paymentId, amount || order.total, opts.source);
      return { checked: true, paid: false, mpStatus, detail: "late_refund_pending" };
    }
    current = { ...order, status: "created", paymentStatus: "pending" };
    console.info(`[MP sync:${opts.source}] order=${order.code} 超时后到账，库存重新预留成功，恢复履约`);
  } else if (order.status === "cancelled") {
    await markLatePayment(order, paymentId, amount || order.total, opts.source);
    return { checked: true, paid: false, mpStatus, detail: "late_refund_pending" };
  }

  // 原子抢占状态迁移，防 webhook 与轮询并发重复开票
  const claimed = await db.order.updateMany({
    where: { id: order.id, status: current.status, paymentStatus: { not: "paid" } },
    data: {
      paymentId, paymentStatus: "paid",
      ...(current.status === "created" ? { status: "paid", stockReserved: false, reservedUntil: null } : {}),
    },
  });
  if (claimed.count) {
    console.info(`[MP sync:${opts.source}] ✅ order=${order.code} payment=${paymentId} MP状态=${mpStatus} 已同步为已付款`);
    await maybeAutoIssue(order.id).catch(() => {});
    const full = await db.order.findUnique({ where: { id: order.id } }).catch(() => null);
    if (full) notifyCustomer(full, "tplOrderPaid").catch(() => {});
  } else {
    const fresh = await db.order.findUnique({ where: { id: order.id }, select: { paymentStatus: true } });
    if (fresh?.paymentStatus !== "paid")
      console.error(`[MP sync:${opts.source}] order=${order.code} 状态并发变化，未能同步已付款，请人工核对`);
  }
  return { checked: true, paid: true, mpStatus };
}

async function markLatePayment(order: OrderLike, paymentId: string, amount: number, source: string) {
  if (order.latePaymentStatus && order.latePaymentStatus !== "none") return;
  await db.order.update({ where: { id: order.id }, data: {
    latePaymentStatus: "refund_pending", latePaymentId: paymentId,
    latePaymentAmount: amount, latePaymentAt: new Date() } }).catch(() => {});
  await db.notification.create({ data: { audience: "admin",
    titlePt: `Pagamento tardio ${order.code}`, titleZh: `迟到付款待退款 ${order.code}`,
    bodyPt: `Pedido cancelado/expirado recebeu pagamento ${paymentId}. Reembolsar manualmente, não enviar.`,
    bodyZh: `订单已取消/超时且库存无法恢复，收到付款 ${paymentId}，请人工退款，不要发货。` } }).catch(() => {});
  console.error(`[MP sync:${source}] ⚠️ order=${order.code} payment=${paymentId} 迟到付款，已标记人工退款`);
}

// 批量同步待付款订单（订单列表/账户概览用）：只查最近的待付款单，限量防拖慢页面
export async function syncPendingOrders(orders: OrderLike[], source: string, limit = 10) {
  const pending = orders.filter(o => o.paymentId && !o.paymentId.startsWith("DEMO-")
    && o.paymentStatus !== "paid" && (o.status === "created" || isExpiredRevivable(o))).slice(0, limit);
  if (!pending.length) return 0;
  const results = await Promise.allSettled(pending.map(o => syncOrderPayment(o, { source })));
  return results.filter(r => r.status === "fulfilled" && r.value.paid).length;
}

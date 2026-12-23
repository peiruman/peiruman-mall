// 订单软删除（回收站）与恢复：仅超管可删测试/无效订单。
// 铁律：已付款未退款、已开真发票(NF-e)、佣金已提现、售后进行中、迟到付款待退款的订单禁止删除，
// 必须先走取消/退款/售后流程；删除未付款单先释放库存预留、冲回佣金、恢复钱包/礼品卡抵扣（幂等）。
import { db } from "./db";
import { releaseReservation, restoreOrderWalletGift } from "./reservations";
import { logOp } from "./pricing";

export const isSuperAdmin = (user: any) =>
  !!user && user.role === "admin" && (!user.adminRole || user.adminRole === "super");

const ACTIVE_RETURN = ["requested", "approved", "returning", "received", "qc_passed"];

// 返回 null=可删；否则中文/葡语拦截原因
export async function orderDeleteBlockReason(orderId: string): Promise<string | null> {
  const o = await db.order.findUnique({ where: { id: orderId },
    include: { invoices: { select: { status: true, demo: true } },
      returns: { select: { status: true } },
      commissions: { select: { status: true } } } });
  if (!o) return "Pedido não encontrado / 订单不存在";
  if (o.deletedAt) return "Pedido já está na lixeira / 订单已在回收站";
  if (o.latePaymentStatus === "refund_pending")
    return "Pagamento tardio aguardando reembolso / 该订单有迟到付款待退款，先退完款再删";
  const paidAlive = o.paymentStatus === "paid" || ["paid", "shipped", "delivered"].includes(o.status);
  if (paidAlive && o.status !== "refunded" && o.paymentStatus !== "refunded")
    return "Pedido pago não pode ser excluído / 已付款订单不能删除，请先点「退款给客户」退款后再删";
  if (o.invoices.some(i => (i.status === "issued" && !i.demo) || ["cancel_failed", "cancel_overdue"].includes(i.status)))
    return "Pedido com NF-e emitida não pode ser excluído / 已开具发票的订单不能删除，请先取消发票/退款";
  if (o.returns.some(r => ACTIVE_RETURN.includes(r.status)))
    return "Devolução em andamento / 该订单售后进行中，处理完售后才能删";
  if (o.commissions.some(c => c.status === "withdrawn"))
    return "Comissão já sacada / 该订单佣金已被代理提现，不能删除（财务记录需保留）";
  return null;
}

export async function softDeleteOrder(user: any, id: string, reason = "") {
  if (!isSuperAdmin(user)) return { ok: false as const, status: 403, error: "Somente o super admin pode excluir pedidos / 只有超级管理员能删除订单" };
  const before = await db.order.findUnique({ where: { id } });
  if (!before) return { ok: false as const, status: 404, error: "Pedido não encontrado / 订单不存在" };
  const block = await orderDeleteBlockReason(id);
  if (block) return { ok: false as const, status: 400, error: block };
  // 未付款单：先释放库存预留（回库存/销量/优惠券、冲佣金、恢复钱包礼品卡，全部幂等）
  if (before.stockReserved) await releaseReservation(id, "cancel").catch(() => {});
  // 原子抢占软删，防并发双删；未付款 created 单删后落 cancelled，恢复回来也不会变成可付款单
  const claimed = await db.order.updateMany({
    where: { id, deletedAt: null },
    data: { deletedAt: new Date(), deletedBy: user.email || user.name || user.id,
      deleteReason: String(reason || "").slice(0, 200) || null,
      ...(before.status === "created" ? { status: "cancelled",
        paymentStatus: before.paymentStatus === "expired" ? "expired" : "cancelled",
        stockReserved: false, reservedUntil: null } : {}) } });
  if (!claimed.count) return { ok: false as const, status: 409, error: "Pedido já excluído / 订单已被删除，请刷新" };
  // 残余佣金冲回 + 钱包/礼品卡抵扣恢复（幂等，已恢复的不重复退）
  await db.commission.updateMany({ where: { orderId: id, status: { in: ["pending", "available", "frozen"] } },
    data: { status: "reversed", frozenFrom: null } }).catch(() => {});
  await db.order.updateMany({ where: { id, fundsFrozen: true }, data: { fundsFrozen: false, frozenAmount: 0 } }).catch(() => {});
  if (["created", "cancelled", "refunded"].includes(before.status))
    await restoreOrderWalletGift(before).catch(() => {});
  await logOp(user, "admin.order.delete", `${before.code} status=${before.status} pay=${before.paymentStatus} R$${before.total} reason=${String(reason || "").slice(0, 100)}`);
  return { ok: true as const, code: before.code };
}

export async function restoreDeletedOrder(user: any, id: string) {
  if (!isSuperAdmin(user)) return { ok: false as const, status: 403, error: "Somente o super admin pode restaurar pedidos / 只有超级管理员能恢复订单" };
  const before = await db.order.findUnique({ where: { id } });
  if (!before || !before.deletedAt) return { ok: false as const, status: 404, error: "Pedido não está na lixeira / 订单不在回收站" };
  const claimed = await db.order.updateMany({ where: { id, deletedAt: { not: null } },
    data: { deletedAt: null, deletedBy: null, deleteReason: null } });
  if (!claimed.count) return { ok: false as const, status: 409, error: "Status já alterado / 状态已被更改，请刷新" };
  await logOp(user, "admin.order.restore", `${before.code} status=${before.status}`);
  return { ok: true as const, code: before.code };
}

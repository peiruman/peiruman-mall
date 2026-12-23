import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { releaseExpiredReservations, isPayableOrder } from "@/lib/reservations";
import { syncPendingOrders } from "@/lib/paymentSync";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
import { round2 } from "@/lib/money";
export const dynamic = "force-dynamic";
// 买家账户中心汇总：订单分状态计数/退货/优惠券/钱包/评价（Amazon/Shopee 式概览）
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "login required" }, { status: 401 });
  const own: any = user.emailVerifiedAt ? { OR: [{ userId: user.id }, { userId: null, customerEmail: user.email }] } : { userId: user.id };
  const where: any = { AND: [own, { deletedAt: null }, { customerHiddenAt: null }] };
  const query = () => db.order.findMany({ where, orderBy: { createdAt: "desc" }, take: 100,
    select: { id: true, code: true, status: true, paymentStatus: true, paymentId: true, paymentMethod: true, total: true, createdAt: true, deliveredAt: true } });
  await syncPendingOrders(await query(), "account-summary").catch(() => {}); // webhook 未达时主动查单同步
  await releaseExpiredReservations().catch(() => {});
  const orders = await query();
  const counts = {
    pendingPay: orders.filter(o => isPayableOrder(o as any)).length,
    toShip: orders.filter(o => o.status === "paid").length,
    shipping: orders.filter(o => o.status === "shipped").length,
    delivered: orders.filter(o => o.status === "delivered").length,
    total: orders.length,
  };
  const orderIds = orders.map(o => o.id); const orderCodes = orders.map(o => o.code);
  const returns = orderIds.length ? await db.returnRequest.findMany({
    where: { orderId: { in: orderIds } }, orderBy: { createdAt: "desc" }, take: 30,
    include: { order: { select: { code: true } } } }) : [];
  const now = new Date();
  const coupons = await db.coupon.findMany({
    where: { active: true, status: "approved", agentId: null,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }] },
    orderBy: { createdAt: "desc" }, take: 20 });
  // 钱包按邮箱归属：仅已验证邮箱合并，未验证显示 0（防冒用他人邮箱）
  const agg = user.emailVerifiedAt ? await db.walletTransaction.aggregate({ where: { email: user.email }, _sum: { amount: true } }) : { _sum: { amount: 0 } };
  const walletTxs = user.emailVerifiedAt ? await db.walletTransaction.findMany({ where: { email: user.email }, orderBy: { createdAt: "desc" }, take: 30 }) : [];
  const walletWithdrawals = await db.customerWithdrawal.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30,
    select: { id: true, amount: true, pixKey: true, pixKeyType: true, status: true, rejectReason: true, createdAt: true, reviewedAt: true, paidAt: true } });
  const reviews = orderCodes.length ? await db.review.findMany({
    where: { orderCode: { in: orderCodes } }, orderBy: { createdAt: "desc" }, take: 30,
    include: { product: { select: { namePt: true, nameZh: true, slug: true, imageUrl: true } } } }) : [];
  // 待评价：已签收且无评价的订单商品数（按订单计）
  const reviewedCodes = new Set(reviews.map(r => r.orderCode));
  const toReview = orders.filter(o => o.status === "delivered" && !reviewedCodes.has(o.code)).length;
  const unreadNotifications = await db.notification.count({ where: { audience: "customer", read: false,
    OR: user.emailVerifiedAt ? [{ userId: user.id }, { userId: null, email: user.email }] : [{ userId: user.id }] } }).catch(() => 0);
  // 代理真实收益（已开通代理才下发）：累计佣金（不含已冲回）/可提现/代理订单数，不虚构
  let agent: any = null;
  const prof = (user as any).agentProfile;
  if (user.role === "agent" && prof && prof.status === "approved") {
    const [earn, avail, agentOrders] = await Promise.all([
      db.commission.aggregate({ where: { agentId: prof.id, status: { not: "reversed" } }, _sum: { amount: true } }),
      db.commission.aggregate({ where: { agentId: prof.id, status: "available" }, _sum: { amount: true } }),
      db.order.count({ where: { agentSlug: prof.slug, deletedAt: null, status: { in: ["paid", "shipped", "delivered"] } } }),
    ]);
    agent = { slug: prof.slug, storeName: prof.storeName, level: prof.level, status: prof.status,
      totalEarnings: round2(earn._sum.amount || 0),
      availableEarnings: round2(avail._sum.amount || 0), orders: agentOrders };
  }
  // 我的电子发票 NF-e：本人订单已开具发票（演示发票明确标注 demo）
  const invoices = orderIds.length ? await db.invoice.findMany({
    where: { orderId: { in: orderIds }, status: "issued" }, orderBy: { createdAt: "desc" }, take: 30,
    include: { order: { select: { code: true } } } }) : [];
  return NextResponse.json({ ok: true, counts, toReview, unreadNotifications, agent,
    invoices: invoices.map(i => ({ orderCode: i.order.code, number: i.number, accessKey: i.accessKey,
      demo: i.demo, amount: i.amount, issuedAt: i.issuedAt })),
    returns: returns.map(r => ({ code: r.code, orderCode: r.order.code, status: r.status, refundAmount: r.refundAmount,
      refundMethod: r.refundMethod, returnType: r.returnType, createdAt: r.createdAt, refundedAt: r.refundedAt })),
    coupons: coupons.filter(c => !c.usageLimit || c.usedCount < c.usageLimit)
      .map(c => ({ code: c.code, type: c.type, value: c.value, minOrder: c.minOrder, expiresAt: c.expiresAt })),
    wallet: { balance: round2(agg._sum.amount || 0),
      hasDocument: !!user.document, documentType: user.documentType || null,
      withdrawals: walletWithdrawals.map(w => ({ ...w, pixKey: plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey) })),
      txs: walletTxs.map(t => ({ amount: t.amount, type: t.type, ref: t.ref, createdAt: t.createdAt })) },
    reviews: reviews.map(r => ({ id: r.id, rating: r.rating, comment: r.comment, reply: r.reply, status: r.status,
      createdAt: r.createdAt, orderCode: r.orderCode, product: { name: r.product.nameZh || r.product.namePt, slug: r.product.slug, imageUrl: r.product.imageUrl } })),
  });
}

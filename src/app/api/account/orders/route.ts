import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { releaseExpiredReservations, isPayableOrder, isExpiredRevivable } from "@/lib/reservations";
import { syncPendingOrders } from "@/lib/paymentSync";
import { orderItemMedia, orderItemMediaInclude } from "@/lib/orderItemMedia";
export const dynamic = "force-dynamic";
// 我的订单（登录用户：按 userId 或下单邮箱匹配）
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "login required" }, { status: 401 });
  const own: any = user.emailVerifiedAt ? { OR: [{ userId: user.id }, { userId: null, customerEmail: user.email }] } : { userId: user.id }; // 邮箱已验证才归户访客单
  const where: any = { AND: [own, { deletedAt: null }, { customerHiddenAt: null }] }; // 后台已删/客户已删记录不显示
  const query = () => db.order.findMany({ where, orderBy: { createdAt: "desc" }, take: 30,
    include: { items: { select: { id: true, productId: true, variantId: true, name: true, color: true, size: true, variantName: true, qty: true, unitPrice: true, ...orderItemMediaInclude } },
      returns: { orderBy: { createdAt: "desc" }, take: 1, select: { code: true, status: true, refundAmount: true, refundedAt: true } },
      invoices: { orderBy: { createdAt: "desc" }, take: 1, select: { number: true, accessKey: true, status: true, demo: true, issuedAt: true } } } });
  // 主动查单兜底：webhook 未达时，列表打开即向 MP 同步待付款订单的到账状态
  await syncPendingOrders(await query(), "order-list").catch(() => {});
  await releaseExpiredReservations().catch(() => {});
  const orders = await query();
  return NextResponse.json({ ok: true, orders: orders.map(o => ({
    code: o.code, status: o.status, paymentStatus: o.paymentStatus, canPay: isPayableOrder(o), expired: isExpiredRevivable(o), total: o.total, method: o.paymentMethod,
    subtotal: o.subtotal, freight: o.freight, discount: o.discount, walletUsed: o.walletUsed, giftCardUsed: o.giftCardUsed,
    refundAmount: o.refundAmount, refundedAt: o.refundedAt,
    lastReturn: o.returns[0] || null, invoice: o.invoices[0] || null,
    trackingCode: o.trackingCode, carrier: o.carrier, trackingUrl: o.trackingUrl, createdAt: o.createdAt, deliveredAt: o.deliveredAt,
    items: o.items.map(i => ({ id: i.id, productId: i.productId, variantId: i.variantId, name: i.name, color: i.color, size: i.size, variantName: i.variantName, qty: i.qty, unitPrice: i.unitPrice, ...orderItemMedia(i) })),
  })) });
}

// 客户删除订单记录（仅隐藏）：只允许已取消/已退款的本人订单，后台与财务记录不受影响
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "login required" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || "").trim();
  if (!code) return NextResponse.json({ ok: false, error: "Pedido inválido / 订单号无效" }, { status: 400 });
  const own: any = user.emailVerifiedAt ? { OR: [{ userId: user.id }, { userId: null, customerEmail: user.email }] } : { userId: user.id };
  const order = await db.order.findFirst({ where: { AND: [own, { code }, { deletedAt: null }] },
    select: { id: true, code: true, status: true, customerHiddenAt: true } });
  if (!order) return NextResponse.json({ ok: false, error: "Pedido não encontrado / 订单不存在" }, { status: 404 });
  if (!["cancelled", "refunded"].includes(order.status))
    return NextResponse.json({ ok: false, error: "Só é possível excluir pedidos cancelados ou reembolsados / 只有已取消或已退款的订单才能删除记录" }, { status: 400 });
  if (!order.customerHiddenAt)
    await db.order.update({ where: { id: order.id }, data: { customerHiddenAt: new Date() } });
  return NextResponse.json({ ok: true, code: order.code });
}

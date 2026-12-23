import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { releaseExpiredReservations } from "@/lib/reservations";
import { syncOrderPayment } from "@/lib/paymentSync";
// 消费者订单查询：订单号 + 邮箱或手机，返回进度与物流轨迹时间线。
// 返回字段白名单（进度/物流/商品/金额/状态）：绝不下发 document、addressJson、
// paymentId、giftCardCode、buyerIp、deviceId、paymentAccountHash、clientRequestId、
// requestHash、riskFlags、invoiceKey、customerEmail/Phone 等敏感/内部字段。
function publicOrder(o: any) {
  return {
    code: o.code, status: o.status, createdAt: o.createdAt,
    customerName: o.customerName,
    subtotal: o.subtotal, freight: o.freight, discount: o.discount, total: o.total,
    walletUsed: o.walletUsed, giftCardUsed: o.giftCardUsed,
    paymentMethod: o.paymentMethod, installments: o.installments, paymentStatus: o.paymentStatus,
    trackingCode: o.trackingCode, carrier: o.carrier, trackingUrl: o.trackingUrl,
    shippedAt: o.shippedAt, deliveredAt: o.deliveredAt,
    items: (o.items || []).map((i: any) => ({
      id: i.id, name: i.name, color: i.color, size: i.size,
      variantName: i.variantName, skuCode: i.skuCode, qty: i.qty, unitPrice: i.unitPrice,
    })),
    trackingEvents: (o.trackingEvents || []).map((e: any) => ({
      id: e.id, status: e.status, titlePt: e.titlePt, titleZh: e.titleZh,
      location: e.location, source: e.source, eventAt: e.eventAt,
    })),
  };
}
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = (searchParams.get("code") || "").trim().toUpperCase();
    const contact = (searchParams.get("email") || searchParams.get("contact") || "").trim();
    if (!code || !contact) return NextResponse.json({ ok: false, error: "Informe pedido e e-mail/telefone" }, { status: 400 });
    const digits = contact.replace(/\D/g, "");
    const found = await db.order.findFirst({ where: { code },
      include: { items: true, trackingEvents: { orderBy: { eventAt: "desc" } } } });
    const phoneDigits = (found?.customerPhone || "").replace(/\D/g, "");
    const order = found && (found.customerEmail.toLowerCase() === contact.toLowerCase()
      || (digits.length >= 8 && phoneDigits.endsWith(digits.slice(-8)))) ? found : null;
    if (!order) return NextResponse.json({ ok: false, error: "Pedido não encontrado / 未找到订单（核对订单号与邮箱/手机）" }, { status: 404 });
    await syncOrderPayment(order, { source: "order-track" }).catch(() => {}); // webhook 未达时主动查单同步
    await releaseExpiredReservations().catch(() => {});
    const fresh = await db.order.findUnique({ where: { code }, include: { items: true, trackingEvents: { orderBy: { eventAt: "desc" } } } }) || order;
    return NextResponse.json({ ok: true, order: publicOrder(fresh) });
  } catch (e) {
    console.error("[orders/track]", e);
    return NextResponse.json({ ok: false, error: "Erro interno / 服务器错误，请稍后再试" }, { status: 500 });
  }
}

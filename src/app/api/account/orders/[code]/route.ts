import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { createPayment, fetchPaymentStatus } from "@/lib/payment";
import { releaseReservation, releaseExpiredReservations, isPayableOrder, isExpiredRevivable, reviveExpiredOrder, paymentTimeoutMinutes, restoreOrderWalletGift } from "@/lib/reservations";
import { freezeOrderFunds } from "@/lib/funds";
import { syncOrderPayment } from "@/lib/paymentSync";
import { reasonLabel, typeLabel, refundDestinationLabel, returnDeadline } from "@/lib/returns";
import { returnStatusLabel } from "@/lib/inventory";
import { orderItemMedia, orderItemMediaInclude } from "@/lib/orderItemMedia";
import { sumMoney } from "@/lib/money";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";

async function ownOrder(code: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const o = await db.order.findUnique({ where: { code }, include: { items: { include: orderItemMediaInclude }, trackingEvents: { orderBy: { eventAt: "desc" } },
      returns: { orderBy: { createdAt: "desc" } } } });
  if (!o) return null;
  const own = o.userId === user.id || (user.emailVerifiedAt && !o.userId && o.customerEmail === user.email);
  return own ? o : null;
}
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  // 成功页/详情页轮询走这里：先主动查 MP 同步到账（webhook 未达兜底），再结算超时
  const before = await ownOrder(params.code);
  if (before) await syncOrderPayment(before, { source: "order-detail" }).catch(() => {});
  await releaseExpiredReservations().catch(() => {});
  const o = await ownOrder(params.code);
  if (!o) return NextResponse.json({ ok: false, error: "Pedido não encontrado / 订单不存在" }, { status: 404 });
  let address: any = {}; try { address = JSON.parse(o.addressJson); } catch {}
  return NextResponse.json({ ok: true, order: {
    code: o.code, status: o.status, paymentStatus: o.paymentStatus, method: o.paymentMethod,
    installments: o.installments, subtotal: o.subtotal, freight: o.freight, discount: o.discount,
    walletUsed: o.walletUsed, giftCardUsed: o.giftCardUsed, total: o.total, couponCode: o.couponCode,
    customerName: o.customerName, customerEmail: o.customerEmail, customerPhone: o.customerPhone,
    address, trackingCode: o.trackingCode, carrier: o.carrier, trackingUrl: o.trackingUrl,
    createdAt: o.createdAt, reservedUntil: o.reservedUntil, shippedAt: o.shippedAt, deliveredAt: o.deliveredAt,
    items: o.items.map(i => ({ id: i.id, name: i.name, color: i.color, size: i.size, variantName: i.variantName, qty: i.qty, unitPrice: i.unitPrice, ...orderItemMedia(i) })),
    trackingEvents: o.trackingEvents.map(e => ({ id: e.id, status: e.status, titlePt: e.titlePt, titleZh: e.titleZh, location: e.location, source: e.source, eventAt: e.eventAt })),
    canPay: isPayableOrder(o), expired: isExpiredRevivable(o),
    canCancel: o.status === "created" || o.status === "paid" || isExpiredRevivable(o), // 未发货可取消（已付款走退款审核）
    canReturn: ["paid", "shipped", "delivered"].includes(o.status),
    returnDeadline: returnDeadline(o.deliveredAt),
    returns: o.returns.map(r => ({ code: r.code, status: r.status, returnType: r.returnType,
      statusZh: returnStatusLabel(r.status, true, r.returnType), statusPt: returnStatusLabel(r.status, false, r.returnType),
      reasonZh: reasonLabel(r.reasonCode, true), reasonPt: reasonLabel(r.reasonCode, false),
      typeZh: typeLabel(r.returnType, true), typePt: typeLabel(r.returnType, false),
      refundAmount: r.refundAmount, refundMethod: r.refundMethod,
      refundDestZh: refundDestinationLabel(r.refundMethod, o.paymentMethod, true),
      refundDestPt: refundDestinationLabel(r.refundMethod, o.paymentMethod, false),
      // 仅退款不退货：不下发寄回码/单号/质检，前端无从显示
      trackingCode: r.returnType === "refund_only" ? null : r.trackingCode,
      reverseCode: r.returnType === "refund_only" ? null : r.reverseCode,
      reverseCarrier: r.returnType === "refund_only" ? null : r.reverseCarrier,
      reverseLabelUrl: r.returnType === "refund_only" ? null : r.reverseLabelUrl,
      rejectReason: r.rejectReason, qcNote: r.returnType === "refund_only" ? null : r.qcNote,
      refundedAt: r.refundedAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
      items: JSON.parse(r.itemsJson || "[]") })),
  } });
}
// 继续付款：待付款订单重新发起 Pix/卡/boleto（金额不变）
export async function POST(req: Request, { params }: { params: { code: string } }) {
  const beforePost = await ownOrder(params.code);
  if (beforePost) await syncOrderPayment(beforePost, { source: "order-action", force: true }).catch(() => {}); // 取消/继续付款前先确认是否已到账，防误取消/重复付款
  const o = await ownOrder(params.code);
  if (!o) return NextResponse.json({ ok: false, error: "Pedido não encontrado / 订单不存在" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "cancel") { // 未发货取消：未付款直接取消；已付款生成仅退款单走商家审核退款
    if (isExpiredRevivable(o)) { // 超时订单主动取消：彻底取消，不再可重新付款
      const claimed = await db.order.updateMany({ where: { id: o.id, status: "cancelled", paymentStatus: "expired" },
        data: { status: "cancelled", paymentStatus: "cancelled" } });
      if (claimed.count) await restoreOrderWalletGift(o).catch(() => {}); // 幂等补恢复（超时时已退则不重复）
      return NextResponse.json({ ok: true, status: "cancelled" });
    }
    if (o.status === "created" && o.paymentStatus !== "paid") {
      await releaseReservation(o.id, "cancel");
      await db.order.update({ where: { id: o.id }, data: { status: "cancelled", paymentStatus: "cancelled" } });
      return NextResponse.json({ ok: true, status: "cancelled" });
    }
    if (o.status === "paid") {
      const code = "DV" + Date.now().toString(36).toUpperCase() + require("crypto").randomBytes(4).toString("hex").toUpperCase();
      const items = o.items.map(i => ({ orderItemId: i.id, name: i.name, variantName: i.variantName, skuCode: i.skuCode, qty: i.qty, unitPrice: i.unitPrice }));
      // 实付总额含钱包/礼品卡抵扣，商家退款时按来源拆分（MP 只退实付部分，钱包/礼品卡分别恢复）
      const refundAmount = sumMoney([o.total, o.walletUsed, o.giftCardUsed]);
      const r = await db.$transaction(async (tx) => {
        const inProgress = await tx.returnRequest.count({ where: { orderId: o.id,
          status: { notIn: ["rejected", "refunded", "cancelled"] } } });
        if (inProgress) return null;
        const already = await tx.returnRequest.aggregate({ where: { orderId: o.id, status: "refunded" }, _sum: { refundAmount: true } });
        if ((already._sum.refundAmount || 0) >= refundAmount - 0.01) return null;
        return tx.returnRequest.create({ data: { code, orderId: o.id, customerEmail: o.customerEmail.toLowerCase(),
          reason: String(b.reason || "买家取消未发货订单 / Cancelamento antes do envio"), reasonCode: "arrependimento",
          returnType: "refund_only", itemsJson: JSON.stringify(items), refundAmount,
          refundMethod: "original", agentSlug: o.agentSlug, noRestock: true, noRestockReason: "未发货取消（不回库，库存由取消流程释放）" } });
      });
      if (!r) return NextResponse.json({ ok: false, error: "Já existe devolução em andamento / 已有进行中的退货/退款单" }, { status: 400 });
      const frozen = await freezeOrderFunds(o.id, code).catch(() => null);
      await db.returnRequest.update({ where: { id: r.id }, data: { fundsFrozen: true, frozenAmount: frozen?.orderFrozen || o.total } }).catch(() => {});
      await db.notification.create({ data: { audience: "admin", titlePt: `Cancelamento solicitado ${o.code}`, titleZh: `买家取消未发货订单 ${o.code}`,
        bodyPt: `Reembolso integral R$ ${(o.total + o.walletUsed + o.giftCardUsed).toFixed(2)} aguardando aprovação (${code})`, bodyZh: `全额退款 R$ ${(o.total + o.walletUsed + o.giftCardUsed).toFixed(2)} 待审核（${code}）` } }).catch(() => {});
      return NextResponse.json({ ok: true, status: "refund_requested", returnCode: code });
    }
    return NextResponse.json({ ok: false, error: "Pedido já enviado; use devolução / 订单已发货，请走退货退款" }, { status: 400 });
  }
  await releaseExpiredReservations().catch(() => {});
  const fresh = await ownOrder(params.code);
  if (fresh && fresh.paymentStatus === "paid")
    return NextResponse.json({ ok: true, payment: { id: fresh.paymentId || "", status: "approved" } });
  if (!fresh || !isPayableOrder(fresh))
    return NextResponse.json({ ok: false, error: "Pedido não está aguardando pagamento / 订单不在待付款状态（已付款、已取消或已发货）" }, { status: 400 });
  const method = ["pix", "card", "boleto"].includes(b.method) ? b.method : fresh.paymentMethod;
  // 禁止换支付方式：订单总额已含 Pix 折扣等原方式优惠，换方式会金额错位；同方式重试，
  // 想换方式请取消订单重新下单（钱包/礼品卡抵扣取消时自动恢复）。
  if (method !== fresh.paymentMethod)
    return NextResponse.json({ ok: false, code: "METHOD_CHANGE_NOT_ALLOWED",
      error: "Não é possível trocar o método de pagamento deste pedido (o total já inclui o desconto do método original). Cancele e faça um novo pedido. / 不能更换该订单的支付方式（总额已含 Pix 等原方式折扣），请取消订单后重新下单选择新方式" }, { status: 400 });
  if (isExpiredRevivable(fresh)) { // 超时后重试：重新预留库存再付款
    const revived = await reviveExpiredOrder(fresh.id, method);
    if (!revived.ok) return NextResponse.json({ ok: false, error: revived.error }, { status: 409 });
  }
  if (method === "card" && !b.cardToken)
    return NextResponse.json({ ok: false, error: "Preencha os dados do cartão / 请填写信用卡信息" }, { status: 400 });
  const cur = await ownOrder(params.code);
  if (!cur || cur.paymentStatus === "paid")
    return NextResponse.json({ ok: true, payment: { id: cur?.paymentId || "", status: "approved" } });
  // 复用未过期支付：已有真实 paymentId 且预留未过期时直接返回原 Pix/boleto，不重复创建 MP 订单
  if (method !== "card" && cur.paymentId && !cur.paymentId.startsWith("DEMO-") && !cur.paymentId.startsWith("CLAIM-")
      && cur.reservedUntil && new Date(cur.reservedUntil) > new Date()) {
    const st: any = await fetchPaymentStatus(cur.paymentId).catch(() => null);
    const dead = st && ["failed", "cancelled", "rejected", "expired", "refunded", "charged_back"].includes(String(st.status));
    if (!dead) {
      const pm = st?.transactions?.payments?.[0]?.payment_method || {};
      return NextResponse.json({ ok: true, reused: true, payment: { id: cur.paymentId,
        status: st?.status === "approved" ? "approved" : "pending",
        qrCode: pm.qr_code, qrCodeBase64: pm.qr_code_base64, ticketUrl: pm.ticket_url || pm.redirect_url } });
    }
  }
  // 并发抢占支付创建权：paymentId 条件更新为 CLAIM 标记，抢不到说明另一请求正在创建
  const timeoutMin = method === "boleto" ? 3 * 24 * 60 : await paymentTimeoutMinutes();
  const claimId = `CLAIM-${cur.code}-${Date.now()}`;
  const claimed = await db.order.updateMany({
    where: { id: cur.id, status: "created", paymentStatus: { not: "paid" }, paymentId: cur.paymentId },
    data: { paymentId: claimId, stockReserved: true, reservedUntil: new Date(Date.now() + timeoutMin * 60000) } });
  if (!claimed.count)
    return NextResponse.json({ ok: false, code: "PAYMENT_IN_PROGRESS",
      error: "Pagamento já está sendo gerado, aguarde alguns segundos / 支付正在生成中，请稍候刷新，不要重复点击" }, { status: 409 });
  const payment = await createPayment({ code: cur.code, total: cur.total, method,
    installments: b.installments || cur.installments || 1, email: cur.customerEmail, name: cur.customerName,
    document: plainSensitive(cur.document, SENSITIVE_CONTEXTS.orderDocument), cardToken: b.cardToken, paymentMethodId: b.paymentMethodId, issuerId: b.issuerId,
    idempotencyKey: claimId });
  // 支付失败/待确认一律回待付款（created+pending）可重试，并刷新预留窗口；只更新仍持有抢占标记的订单
  const updated = await db.order.updateMany({ where: { id: cur.id, paymentId: claimId }, data: {
    paymentId: payment.id || cur.paymentId, paymentMethod: method,
    paymentStatus: payment.status === "approved" ? "paid" : "pending",
    status: payment.status === "approved" ? "paid" : "created",
    ...(payment.status === "approved" ? { stockReserved: false, reservedUntil: null }
      : { stockReserved: true, reservedUntil: new Date(Date.now() + timeoutMin * 60000) }) } });
  if (!updated.count && payment.status === "approved")
    console.error(`[repay] order=${cur.code} 支付已批准但订单状态已被并发更改，请人工核对 payment=${payment.id}`);
  return NextResponse.json({ ok: payment.status !== "failed", payment });
}

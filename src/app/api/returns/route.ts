import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { notifyAgentBySlug, returnStatusLabel } from "@/lib/inventory";
import { freezeOrderFunds, unfreezeOrderFunds } from "@/lib/funds";
import { RETURN_REASONS, RETURN_TYPES, reasonLabel, typeLabel, returnDeadline } from "@/lib/returns";
import { round2, sumMoney, subMoney } from "@/lib/money";

// 消费者退货：7天内申请（CDC art.49），订单号+邮箱核验；寄回单号登记；查询进度
export async function POST(req: Request) {
  const b = await req.json();
  try {
    if (b.action === "return.cancel") { // 顾客撤销申请 → 解冻资金
      const r = await db.returnRequest.findFirst({ where: { code: String(b.code || "").toUpperCase(), customerEmail: String(b.email || "").toLowerCase() } });
      if (!r) return NextResponse.json({ error: "Devolução não encontrada / 退货单不存在" }, { status: 404 });
      if (!["requested", "approved"].includes(r.status)) return NextResponse.json({ error: "Não pode cancelar nesta etapa / 当前阶段不能撤销" }, { status: 400 });
      const claimed = await db.returnRequest.updateMany({ where: { id: r.id, status: r.status },
        data: { status: "cancelled", fundsFrozen: false, frozenAmount: 0 } });
      if (!claimed.count) return NextResponse.json({ error: "Status já alterado / 状态已被更改，请刷新" }, { status: 409 });
      await unfreezeOrderFunds(r.orderId, r.code);
      return NextResponse.json({ ok: true, status: "cancelled" });
    }
    if (b.action === "return.tracking") { // 审核通过后登记寄回物流
      const r = await db.returnRequest.findFirst({ where: { code: String(b.code || "").toUpperCase(), customerEmail: String(b.email || "").toLowerCase() } });
      if (!r) return NextResponse.json({ error: "Devolução não encontrada / 退货单不存在" }, { status: 404 });
      if (r.returnType === "refund_only") return NextResponse.json({ error: "Só reembolso, sem devolução / 仅退款无需寄回，不用填单号" }, { status: 400 });
      if (!["approved", "returning"].includes(r.status)) return NextResponse.json({ error: "Aguardando aprovação / 尚未审核通过" }, { status: 400 });
      const claimed = await db.returnRequest.updateMany({ where: { id: r.id, status: r.status },
        data: { status: "returning", trackingCode: String(b.trackingCode || "") } });
      if (!claimed.count) return NextResponse.json({ error: "Status já alterado / 状态已被更改，请刷新" }, { status: 409 });
      await notifyAgentBySlug(r.agentSlug, `Devolução ${r.code} a caminho`, `退货单 ${r.code} 已寄回`, `Rastreio: ${b.trackingCode}`, `寄回单号：${b.trackingCode}`);
      return NextResponse.json({ ok: true, status: "returning" });
    }
    // 事务内重读订单与既有退货单做累计校验并创建，防并发双退/超退（SQLite 事务串行化）
    const created = await db.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { code: String(b.orderCode || "").toUpperCase(), customerEmail: String(b.email || "").trim().toLowerCase() },
        include: { items: true, returns: true } });
      if (!order) throw new Error("NOT_FOUND");
      if (!["paid", "shipped", "delivered"].includes(order.status)) throw new Error("NOT_PAID");
      // CDC art.49：7天自签收日起算（未签收的退款申请不受此限并冻结资金）
      if (order.deliveredAt) {
        const days = (Date.now() - new Date(order.deliveredAt).getTime()) / 864e5;
        const qualityReasons = ["quality","damaged","wrong_item","not_received"];
        const limitDays = qualityReasons.includes(b.reason) ? 90 : 7; // CDC: 无理由7天，质量保修90天
        if (days > limitDays) throw new Error(`DEADLINE:${limitDays}`);
      }
      if (order.returns.some(r => !["rejected", "refunded", "cancelled"].includes(r.status)))
        throw new Error("IN_PROGRESS");
      // 退货明细：默认整单，可传 items [{orderItemId,qty}]；同商品重复行合并
      const reqItems: any[] = Array.isArray(b.items) && b.items.length ? b.items : order.items.map(i => ({ orderItemId: i.id, qty: i.qty }));
      // 累计已退数量含进行中与已退款退货单，不能超过购买数量
      const returnedQty: Record<string, number> = {};
      for (const r of order.returns.filter(r => !["rejected", "cancelled"].includes(r.status)))
        for (const it of JSON.parse(r.itemsJson || "[]")) returnedQty[it.orderItemId] = (returnedQty[it.orderItemId] || 0) + it.qty;
      const byItem = new Map<string, any>(); let gross = 0;
      for (const ri of reqItems) {
        const oi = order.items.find(i => i.id === ri.orderItemId);
        if (!oi) throw new Error("BAD_ITEM");
        const remain = oi.qty - (returnedQty[oi.id] || 0);
        const qty = parseInt(ri.qty || remain);
        if (qty <= 0 || qty > remain) throw new Error(`BAD_QTY:${oi.name}:${remain}`);
        returnedQty[oi.id] = (returnedQty[oi.id] || 0) + qty; // 同单重复行累计，防超退
        const prev = byItem.get(oi.id);
        if (prev) prev.qty += qty;
        else byItem.set(oi.id, { orderItemId: oi.id, name: oi.name, variantName: oi.variantName, skuCode: oi.skuCode, qty, unitPrice: oi.unitPrice });
        gross += oi.unitPrice * qty;
      }
      const items = [...byItem.values()];
      if (!items.length) throw new Error("NO_ITEMS");
      // 退款金额：按商品占比分摊折扣；全部商品全退时含运费（CDC 全额退款），部分退不含运费。
      // returnedQty 已含本次数量，整单判断不再重复加本次（旧 bug）。
      const isFullReturn = order.items.every(oi => (returnedQty[oi.id] || 0) >= oi.qty);
      const discountShare = order.subtotal > 0 ? order.discount * (gross / order.subtotal) : 0;
      let amount = round2(gross - discountShare + (isFullReturn ? order.freight : 0));
      // 累计退款上限 = 实付总额（MP 实付 + 钱包抵扣 + 礼品卡抵扣），扣已退/进行中金额
      const totalPaid = sumMoney([order.total, order.walletUsed, order.giftCardUsed]);
      const alreadyClaimed = order.returns.filter(r => !["rejected", "cancelled"].includes(r.status))
        .reduce((sum, r) => sum + r.refundAmount, 0);
      amount = Math.min(amount, Math.max(0, subMoney(totalPaid, alreadyClaimed)));
      if (amount <= 0) throw new Error("NO_AMOUNT");
      // 永久发放/退款不退货：退货商品全部为 noRestock 商品时自动不回库
      const prodIds = [...new Set(items.map((i: any) => order.items.find((o: any) => o.id === i.orderItemId)?.productId).filter(Boolean))];
      const prods = await tx.product.findMany({ where: { id: { in: prodIds as string[] } }, select: { noRestock: true } });
      const autoNoRestock = prods.length > 0 && prods.every(p => p.noRestock);
      const reasonCode = RETURN_REASONS.some(r => r.code === b.reasonCode) ? b.reasonCode : "outro";
      const returnType = RETURN_TYPES.some(t => t.code === b.returnType) ? b.returnType : "return_refund";
      const code = "DV" + Date.now().toString(36).toUpperCase() + require("crypto").randomBytes(4).toString("hex").toUpperCase();
      const r = await tx.returnRequest.create({ data: {
        code, orderId: order.id, customerEmail: order.customerEmail.toLowerCase(),
        reason: String(b.reason || ""), reasonCode, returnType, itemsJson: JSON.stringify(items),
        refundAmount: amount,
        refundMethod: b.refundMethod === "wallet" ? "wallet" : "original", resolution: b.resolution === "exchange" ? "exchange" : "refund", exchangeNote: b.exchangeNote || null,
        agentSlug: order.agentSlug,
        noRestock: autoNoRestock || returnType === "refund_only",
        noRestockReason: returnType === "refund_only" ? "仅退款不退货（不回库）" : autoNoRestock ? "商品设为永久发放/退款不退货（不回库）" : null } });
      return { order, r, code, reasonCode, returnType };
    }).catch((e: any) => ({ error: String(e?.message || e) } as any));
    if (created.error) {
      const msg = created.error as string;
      if (msg === "NOT_FOUND") return NextResponse.json({ error: "Pedido não encontrado / 订单不存在或邮箱不符" }, { status: 404 });
      if (msg === "NOT_PAID") return NextResponse.json({ error: "Pedido ainda não entregue/pago / 订单未付款或未发货，不能退货" }, { status: 400 });
      if (msg.startsWith("DEADLINE:")) return NextResponse.json({ error: `Prazo encerrado (${msg.slice(9)} dias) / 已超过退货期限（${msg.slice(9)}天），请联系客服` }, { status: 400 });
      if (msg === "IN_PROGRESS") return NextResponse.json({ error: "Já existe devolução em andamento / 已有进行中的退货单" }, { status: 400 });
      if (msg === "BAD_ITEM") return NextResponse.json({ error: "Item inválido / 退货商品无效" }, { status: 400 });
      if (msg.startsWith("BAD_QTY:")) { const [, name, remain] = msg.split(":");
        return NextResponse.json({ error: `Quantidade inválida: ${name} (restam ${remain}) / 退货数量超过可退数量（剩余 ${remain}）` }, { status: 400 }); }
      if (msg === "NO_ITEMS") return NextResponse.json({ error: "Nenhum item / 未选择退货商品" }, { status: 400 });
      if (msg === "NO_AMOUNT") return NextResponse.json({ error: "Valor já reembolsado integralmente / 该订单已全额退款，不能重复申请" }, { status: 400 });
      throw new Error(msg);
    }
    const { order, r, code, reasonCode, returnType } = created;
    // 未确认收货（paid/shipped）申请退款：立即冻结订单资金（代理佣金冻结不可提现）
    let frozenInfo: any = null;
    if (order.status !== "delivered") {
      frozenInfo = await freezeOrderFunds(order.id, code);
      await db.returnRequest.update({ where: { id: r.id }, data: { fundsFrozen: true, frozenAmount: frozenInfo.orderFrozen || order.total } });
    }
    await db.notification.create({ data: { audience: "admin", titlePt: `Nova devolução ${code}`, titleZh: `新退货申请 ${code}`,
      bodyPt: `Pedido ${order.code} · ${typeLabel(returnType, false)} · ${reasonLabel(reasonCode, false)} · R$ ${r.refundAmount.toFixed(2)}`, bodyZh: `订单 ${order.code} · ${typeLabel(returnType, true)} · ${reasonLabel(reasonCode, true)} · 退款 R$ ${r.refundAmount.toFixed(2)}` } }).catch(() => {});
    await notifyAgentBySlug(order.agentSlug, `Cliente solicitou devolução ${code}`, `顾客申请退货 ${code}`,
      `Pedido ${order.code} · R$ ${r.refundAmount.toFixed(2)}`, `订单 ${order.code} · 退款 R$ ${r.refundAmount.toFixed(2)}`);
    return NextResponse.json({ ok: true, code, refundAmount: r.refundAmount, status: r.status, reasonCode, returnType,
      reasonLabelPt: reasonLabel(reasonCode, false), reasonLabelZh: reasonLabel(reasonCode, true),
      typeLabelPt: typeLabel(returnType, false), typeLabelZh: typeLabel(returnType, true),
      returnFreightPayer: "seller", deadline: returnDeadline(order.deliveredAt),
      noRestock: r.noRestock, fundsFrozen: !!frozenInfo, frozenAmount: frozenInfo?.orderFrozen || 0, statusLabel: returnStatusLabel(r.status, false) });
  } catch (e: any) { return NextResponse.json({ error: e.message || "Erro" }, { status: 500 }); }
}
export async function GET(req: Request) {
  // 返回字段白名单（进度/物流/商品/金额/状态）：不下发 customerEmail、orderId、
  // commissionDeducted、qcNote、noRestockReason、fundsFrozen/frozenAmount、agentSlug 等内部字段。
  const { searchParams } = new URL(req.url);
  const email = (searchParams.get("email") || "").toLowerCase();
  const code = (searchParams.get("code") || "").toUpperCase();
  const orderCode = (searchParams.get("orderCode") || "").toUpperCase();
  const r = await db.returnRequest.findFirst({
    where: { customerEmail: email, ...(code ? { code } : { order: { code: orderCode } }) },
    select: { code: true, status: true, returnType: true, reasonCode: true, reason: true,
      itemsJson: true, refundAmount: true, refundMethod: true, refundedAt: true,
      rejectReason: true, trackingCode: true, reverseCode: true, reverseCarrier: true,
      reverseLabelUrl: true, resolution: true, exchangeOrderCode: true, exchangeStatus: true,
      createdAt: true, updatedAt: true,
      order: { select: { code: true, total: true, paymentMethod: true, deliveredAt: true, freight: true } } },
    orderBy: { createdAt: "desc" } });
  if (!r) return NextResponse.json({ ok: false, error: "Devolução não encontrada" }, { status: 404 });
  const wallet = await db.walletTransaction.aggregate({ where: { email }, _sum: { amount: true } });
  const refundOnly = r.returnType === "refund_only";
  return NextResponse.json({ ok: true, return: { ...r,
    ...(refundOnly ? { trackingCode: null, reverseCode: null, reverseCarrier: null, reverseLabelUrl: null } : {}),
    statusLabelPt: returnStatusLabel(r.status, false, r.returnType), statusLabelZh: returnStatusLabel(r.status, true, r.returnType),
    reasonLabelPt: reasonLabel(r.reasonCode, false), reasonLabelZh: reasonLabel(r.reasonCode, true),
    typeLabelPt: typeLabel(r.returnType, false), typeLabelZh: typeLabel(r.returnType, true), deadline: returnDeadline(r.order.deliveredAt) },
    walletBalance: wallet._sum.amount || 0 });
}

// 库存预留全链路：下单预留（原子扣减）→ 支付确认 → 取消/支付超时自动释放
// 资金：取消/超时终态恢复钱包抵扣与礼品卡抵扣（按流水净额幂等，重复释放不重复退）；
// 超时复活重新付款时重新扣减已恢复的钱包/礼品卡，余额不足拒绝复活（防折扣双花）。
import { db, getSettings } from "./db";
import { adjustStock } from "./inventory";
import { unfreezeOrderFunds } from "./funds";

import { round2, subMoney } from "./money";

export async function paymentTimeoutMinutes() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const n = parseInt(s.paymentTimeoutMinutes || process.env.PAYMENT_TIMEOUT_MINUTES || "30");
  return n > 0 ? n : 30;
}

type OrderFunds = { id: string; code: string; customerEmail: string; walletUsed: number;
  giftCardCode: string | null; giftCardUsed: number };

// 恢复订单钱包/礼品卡抵扣（幂等）：
// - 全额模式（取消/超时/终态）：按扣减流水净额恢复，已通过退货单恢复的部分不重复退；
// - 指定金额模式（退货退款拆分）：按 ref（退货单号）查已有恢复流水防重复。
export async function restoreOrderWalletGift(order: OrderFunds,
  opts: { walletAmount?: number; giftAmount?: number; ref?: string } = {}) {
  const email = order.customerEmail.toLowerCase();
  const explicit = opts.walletAmount !== undefined || opts.giftAmount !== undefined;
  const ref = opts.ref || order.code;
  return db.$transaction(async (tx) => {
    let walletRestored = 0, giftRestored = 0;
    // ---- 钱包 ----
    if (explicit) {
      const amt = round2(opts.walletAmount || 0);
      if (amt > 0) {
        const done = await tx.walletTransaction.findFirst({ where: { email, ref, type: "return_refund" } });
        if (!done) {
          await tx.walletTransaction.create({ data: { email, amount: amt, type: "return_refund", ref,
            idempotencyKey: `return_refund:${ref}:${email}` } });
          walletRestored = amt;
        }
      }
    } else if (order.walletUsed > 0) {
      const agg = await tx.walletTransaction.aggregate({
        where: { email, ref: order.code, type: { in: ["checkout_deduct", "checkout_restore"] } }, _sum: { amount: true } });
      const netDeducted = round2(-(agg._sum.amount || 0));
      const returnCodes = (await tx.returnRequest.findMany({ where: { orderId: order.id }, select: { code: true } })).map(r => r.code);
      const viaReturns = returnCodes.length ? round2((await tx.walletTransaction.aggregate({
        where: { email, ref: { in: returnCodes }, type: "return_refund" }, _sum: { amount: true } }))._sum.amount || 0) : 0;
      const amt = round2(Math.max(0, Math.min(order.walletUsed, netDeducted) - Math.min(order.walletUsed, viaReturns)));
      if (amt > 0) {
        const restoreCycle = await tx.walletTransaction.count({ where: { email, ref: order.code, type: "checkout_restore" } });
        await tx.walletTransaction.create({ data: { email, amount: amt, type: "checkout_restore", ref: order.code,
          idempotencyKey: `checkout_restore:${order.code}:${email}:${restoreCycle}` } });
        walletRestored = amt;
      }
    }
    // ---- 礼品卡 ----
    const giftWant = explicit ? round2(opts.giftAmount || 0) : order.giftCardUsed;
    if (order.giftCardCode && giftWant > 0) {
      const card = await tx.giftCard.findUnique({ where: { code: order.giftCardCode } });
      if (card) {
        let amt = 0;
        if (explicit) {
          const done = await tx.giftCardTx.findFirst({ where: { giftCardId: card.id, ref, type: "refund" } });
          if (!done) amt = giftWant;
        } else {
          const agg = await tx.giftCardTx.aggregate({
            where: { giftCardId: card.id, ref: order.code, type: { in: ["redeem", "refund"] } }, _sum: { amount: true } });
          const netRedeemed = round2(-(agg._sum.amount || 0));
          const returnCodes = (await tx.returnRequest.findMany({ where: { orderId: order.id }, select: { code: true } })).map(r => r.code);
          const viaReturns = returnCodes.length ? round2((await tx.giftCardTx.aggregate({
            where: { giftCardId: card.id, ref: { in: returnCodes }, type: "refund" }, _sum: { amount: true } }))._sum.amount || 0) : 0;
          amt = round2(Math.max(0, Math.min(order.giftCardUsed, netRedeemed) - viaReturns));
        }
        if (amt > 0) {
          // 条件加回：active/used 卡恢复可用；disabled 卡只加余额不擅自启用
          const r = await tx.giftCard.updateMany({ where: { id: card.id, status: { in: ["active", "used"] } },
            data: { balance: { increment: amt }, status: "active" } });
          if (!r.count) await tx.giftCard.updateMany({ where: { id: card.id }, data: { balance: { increment: amt } } });
          await tx.giftCardTx.create({ data: { giftCardId: card.id, amount: amt, type: "refund", ref } });
          giftRestored = amt;
        }
      }
    }
    return { walletRestored, giftRestored };
  });
}

// 超时复活时重新扣减已恢复的钱包/礼品卡（净额已扣满的旧单跳过）；余额不足抛错拒绝复活
async function redeductWalletGift(order: OrderFunds) {
  const email = order.customerEmail.toLowerCase();
  await db.$transaction(async (tx) => {
    if (order.walletUsed > 0) {
      const agg = await tx.walletTransaction.aggregate({
        where: { email, ref: order.code, type: { in: ["checkout_deduct", "checkout_restore"] } }, _sum: { amount: true } });
      const need = subMoney(order.walletUsed, Math.max(0, -(agg._sum.amount || 0)));
      if (need > 0) {
        const bal = await tx.walletTransaction.aggregate({ where: { email }, _sum: { amount: true } });
        if ((bal._sum.amount || 0) < need - 0.001) throw new Error("WALLET_INSUFFICIENT");
        const deductCycle = await tx.walletTransaction.count({ where: { email, ref: order.code, type: "checkout_deduct" } });
        await tx.walletTransaction.create({ data: { email, amount: -need, type: "checkout_deduct", ref: order.code,
          idempotencyKey: `checkout_deduct:${order.code}:${email}:${deductCycle}` } });
      }
    }
    if (order.giftCardCode && order.giftCardUsed > 0) {
      const card = await tx.giftCard.findUnique({ where: { code: order.giftCardCode } });
      if (!card) throw new Error("GIFTCARD_INSUFFICIENT");
      const agg = await tx.giftCardTx.aggregate({
        where: { giftCardId: card.id, ref: order.code, type: { in: ["redeem", "refund"] } }, _sum: { amount: true } });
      const need = subMoney(order.giftCardUsed, Math.max(0, -(agg._sum.amount || 0)));
      if (need > 0) {
        const r = await tx.giftCard.updateMany({ where: { id: card.id, status: { in: ["active", "used"] }, balance: { gte: need } },
          data: { balance: { decrement: need } } });
        if (!r.count) throw new Error("GIFTCARD_INSUFFICIENT");
        await tx.giftCardTx.create({ data: { giftCardId: card.id, amount: -need, type: "redeem", ref: order.code } });
        const after = await tx.giftCard.findUnique({ where: { id: card.id } });
        if (after && after.balance <= 0)
          await tx.giftCard.updateMany({ where: { id: card.id, status: "active", balance: { lte: 0 } }, data: { status: "used" } });
      }
    }
  });
}

// 释放单个订单预留库存（取消/超时），佣金冲回，钱包/礼品卡抵扣恢复
export async function releaseReservation(orderId: string, reason: "cancel" | "timeout") {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order || !order.stockReserved) return false;
  // 原子抢占释放权，防并发重复释放
  const claimed = await db.order.updateMany({ where: { id: orderId, stockReserved: true },
    data: { stockReserved: false, reservedUntil: null,
      ...(reason === "timeout" ? { status: "cancelled", paymentStatus: "expired" } : {}) } });
  if (!claimed.count) return false;
  for (const oi of order.items)
    await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: oi.qty,
      reason: reason === "timeout" ? "timeout_release" : "cancel", ref: order.code }).catch(() => {});
  // 回滚未付款占用的优惠券次数与销量（防刷券/刷销量）
  if (order.couponCode) await db.coupon.updateMany({ where: { code: order.couponCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } }).catch(() => {});
  for (const oi of order.items) await db.product.updateMany({ where: { id: oi.productId, salesCount: { gte: oi.qty } }, data: { salesCount: { decrement: oi.qty } } }).catch(() => {});
  await db.commission.updateMany({ where: { orderId, status: { in: ["pending", "available", "frozen"] } },
    data: { status: "reversed", frozenFrom: null } });
  await unfreezeOrderFunds(orderId, order.code).catch(() => {});
  // 终态恢复钱包/礼品卡抵扣（幂等，失败不阻断释放但记录）
  await restoreOrderWalletGift(order).catch((e: any) =>
    console.error("[funds restore] 钱包/礼品卡恢复失败", order.code, e?.message || e));
  return true;
}
// 扫描并释放所有支付超时未付订单（下单/查询/后台打开时懒触发，无需 cron；也可定时调接口）
export async function releaseExpiredReservations() {
  const expired = await db.order.findMany({
    where: { stockReserved: true, status: "created", paymentStatus: "pending", reservedUntil: { lt: new Date() } },
    select: { id: true, code: true, status: true, paymentStatus: true, paymentId: true, paymentMethod: true, total: true, latePaymentStatus: true }, take: 100 });
  let released = 0;
  for (const o of expired) {
    // 超时释放前先主动查 MP：已扫码付款只是 webhook 未达的，同步已付款，绝不误取消
    if (o.paymentId && !o.paymentId.startsWith("DEMO-") && !o.paymentId.startsWith("CLAIM-")) {
      try {
        const { syncOrderPayment } = await import("./paymentSync");
        const r = await syncOrderPayment(o, { source: "expiry-check", force: true });
        if (r.paid) continue;
      } catch (e: any) { console.error("[MP sync:expiry-check] 查单异常", o.code, e?.message || e); }
    }
    if (await releaseReservation(o.id, "timeout")) released++;
  }
  return { released, codes: expired.map(o => o.code) };
}

// 可付款判定（详情页入口与继续付款接口共用同一口径，避免页面显示可付、接口却拒绝）：
// 待付款 created，或支付超时被取消（cancelled+expired，可重新预留库存后重试）；用户主动取消不可付。
export const isExpiredRevivable = (o: { status: string; paymentStatus: string }) =>
  o.status === "cancelled" && o.paymentStatus === "expired";
export const isPayableOrder = (o: { status: string; paymentStatus: string }) =>
  (o.status === "created" && o.paymentStatus !== "paid") || isExpiredRevivable(o);
// 超时订单重新付款前重新原子预留库存（防超卖），并恢复超时释放时回滚的销量/优惠券/佣金，
// 同时重新扣减超时时已恢复的钱包/礼品卡（余额不足拒绝复活，请取消重下）。
export async function reviveExpiredOrder(orderId: string, method: string) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order || !isExpiredRevivable(order)) return { ok: false as const, error: "not_expired" };
  const reserved: typeof order.items = [];
  const releaseStock = async () => {
    for (const oi of reserved)
      await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: oi.qty, reason: "cancel", ref: order.code }).catch(() => {});
  };
  try {
    for (const oi of order.items) {
      await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: -oi.qty, reason: "reserve", ref: order.code });
      reserved.push(oi);
    }
  } catch (e: any) {
    await releaseStock();
    return { ok: false as const, error: /Esgotado|售罄/.test(e?.message || "")
      ? "Esgotado: o pedido expirou e o estoque acabou. Faça um novo pedido. / 订单已超时且库存已售罄，请重新下单"
      : `Erro ao reservar estoque: ${e?.message || e}` };
  }
  const timeoutMin = method === "boleto" ? 3 * 24 * 60 : await paymentTimeoutMinutes();
  // 原子抢占复活权，防并发重复复活
  const claimed = await db.order.updateMany({ where: { id: orderId, status: "cancelled", paymentStatus: "expired" },
    data: { status: "created", paymentStatus: "pending", stockReserved: true,
      reservedUntil: new Date(Date.now() + timeoutMin * 60000) } });
  if (!claimed.count) {
    await releaseStock();
    return { ok: false as const, error: "not_expired" };
  }
  try {
    await redeductWalletGift(order);
  } catch (e: any) {
    // 钱包/礼品卡余额已被花掉：回滚复活与库存，订单保持超时取消，请重新下单
    await db.order.updateMany({ where: { id: orderId, status: "created", paymentStatus: "pending" },
      data: { status: "cancelled", paymentStatus: "expired", stockReserved: false, reservedUntil: null } }).catch(() => {});
    await releaseStock();
    return { ok: false as const, error: e?.message === "GIFTCARD_INSUFFICIENT"
      ? "Vale-presente sem saldo suficiente para reativar o pedido. Faça um novo pedido. / 礼品卡余额不足以恢复该订单，请重新下单"
      : "Saldo da carteira insuficiente para reativar o pedido. Faça um novo pedido. / 钱包余额不足以恢复该订单（抵扣已退回并可能已使用），请重新下单" };
  }
  for (const oi of order.items)
    await db.product.update({ where: { id: oi.productId }, data: { salesCount: { increment: oi.qty } } }).catch(() => {});
  if (order.couponCode) {
    const coupon = await db.coupon.findUnique({ where: { code: order.couponCode } }).catch(() => null);
    if (coupon) await db.coupon.updateMany({
      where: { id: coupon.id, ...(coupon.usageLimit ? { usedCount: { lt: coupon.usageLimit } } : {}) },
      data: { usedCount: { increment: 1 } } }).catch(() => {});
  }
  // 自购冻结佣金复活后仍冻结，其余恢复待结算
  await db.commission.updateMany({ where: { orderId, status: "reversed", note: { contains: "self_purchase" } },
    data: { status: "frozen", frozenFrom: "pending" } }).catch(() => {});
  await db.commission.updateMany({ where: { orderId, status: "reversed" }, data: { status: "pending" } }).catch(() => {});
  return { ok: true as const };
}

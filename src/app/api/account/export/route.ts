import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
import { round2 } from "@/lib/money";
export const dynamic = "force-dynamic";

// 买家导出我的数据（LGPD 查阅/可携带）：GET /api/account/export 下载 JSON。
// 只含本人资料/订单/退货/钱包流水/提现，字段逐个白名单挑选：
// 绝不含密码哈希、tokenVersion、权限、支付账号哈希、IP/设备等内部字段。
// 订单归属与账户中心一致：邮箱已验证才合并同邮箱访客单，未验证只认 userId，
// 防止冒用他人邮箱导出其订单。单类上限 5000 条。
const MAX_ROWS = 5000;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Faça login / 请先登录", { status: 401 });

  const orderWhere: any = user.emailVerifiedAt
    ? { OR: [{ userId: user.id }, { userId: null, customerEmail: user.email }] }
    : { userId: user.id };
  const orders = await db.order.findMany({
    where: orderWhere, orderBy: { createdAt: "desc" }, take: MAX_ROWS,
    select: {
      code: true, createdAt: true, status: true, paymentStatus: true, paymentMethod: true,
      installments: true, subtotal: true, freight: true, discount: true, total: true,
      couponCode: true, walletUsed: true, giftCardUsed: true, agentSlug: true,
      customerName: true, customerEmail: true, customerPhone: true, addressJson: true,
      trackingCode: true, carrier: true, shippedAt: true, deliveredAt: true,
      items: { select: { name: true, variantName: true, color: true, size: true, skuCode: true, qty: true, unitPrice: true } },
    },
  });
  const orderCodes = orders.map(o => o.code);
  const [returns, walletTxs, walletAgg, withdrawals, reviews] = await Promise.all([
    orderCodes.length ? db.returnRequest.findMany({
      where: { order: { code: { in: orderCodes } } }, orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: {
        code: true, createdAt: true, status: true, reasonCode: true, reason: true,
        returnType: true, refundAmount: true, refundMethod: true, refundedAt: true,
        itemsJson: true, trackingCode: true, resolution: true,
        order: { select: { code: true } },
      },
    }) : Promise.resolve([]),
    // 钱包流水按邮箱归属：仅已验证邮箱导出，未验证不下发（防冒用他人邮箱导出）
    user.emailVerifiedAt ? db.walletTransaction.findMany({
      where: { email: user.email }, orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: { amount: true, type: true, ref: true, createdAt: true },
    }) : Promise.resolve([]),
    user.emailVerifiedAt ? db.walletTransaction.aggregate({ where: { email: user.email }, _sum: { amount: true } }) : Promise.resolve({ _sum: { amount: 0 } }),
    db.customerWithdrawal.findMany({
      where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: { amount: true, pixKey: true, pixKeyType: true, status: true, createdAt: true, paidAt: true },
    }),
    orderCodes.length ? db.review.findMany({
      where: { orderCode: { in: orderCodes } }, orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: { rating: true, comment: true, status: true, orderCode: true, createdAt: true },
    }) : Promise.resolve([]),
  ]);

  const parse = (s: string) => { try { return JSON.parse(s); } catch { return s; } };
  const data = {
    exportedAt: new Date().toISOString(),
    profile: {
      name: user.name, email: user.email, phone: user.phone, role: user.role,
      document: plainSensitive(user.document, SENSITIVE_CONTEXTS.userDocument) || null, documentType: user.documentType,
      emailVerifiedAt: user.emailVerifiedAt, createdAt: user.createdAt,
    },
    orders: orders.map(o => ({ ...o, document: plainSensitive((o as any).document, SENSITIVE_CONTEXTS.orderDocument) || null,
      documentBlindIndex: undefined, address: parse(o.addressJson), addressJson: undefined })),
    returns: returns.map(r => ({ ...r, orderCode: r.order.code, order: undefined, items: parse(r.itemsJson), itemsJson: undefined })),
    wallet: {
      balance: round2(walletAgg._sum.amount || 0),
      transactions: walletTxs,
      withdrawals: withdrawals.map(w => ({ ...w, pixKey: plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey) })),
    },
    reviews,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename=peiruman-meus-dados-${stamp}.json`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

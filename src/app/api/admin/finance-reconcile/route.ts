// 收款对账（Mercado Pago ↔ 本地订单）：
// - 单笔 {orderId} 或批量（最近 20 笔有真实 paymentId 的订单，串行查 MP 防限流）。
// - MP 未配置凭据时明确返回 configured:false，不假装已核对。
// - 差异只标记不擅自改账；例外沿用既有 paymentSync 逻辑：MP 已批准而本地未付款 →
//   syncOrderPayment 同步（含金额/外部引用校验）；MP 退款/拒付 → handleReversedPayment 冻结佣金。
// 权限：finance。
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { paymentConfig, fetchPaymentStatus } from "@/lib/payment";
import { syncOrderPayment, handleReversedPayment } from "@/lib/paymentSync";

const isRealPaymentId = (id?: string | null) =>
  !!id && !id.startsWith("DEMO-") && !id.startsWith("CLAIM-");

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance"))
    return NextResponse.json({ error: "Sem permissão / 无财务权限" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const orderId = typeof body?.orderId === "string" ? body.orderId : "";
  const cfg = await paymentConfig();
  if (!cfg.configured)
    return NextResponse.json({ ok: false, configured: false,
      error: "Mercado Pago 凭据未配置（支付页填写密钥并启用后才能在线对账），当前仅能看本地对账视图" });

  const select = { id: true, code: true, status: true, paymentStatus: true, paymentId: true,
    paymentMethod: true, total: true, latePaymentStatus: true } as const;
  const orders = orderId
    ? await db.order.findMany({ where: { id: orderId }, select })
    : (await db.order.findMany({ where: { paymentId: { not: null } },
        orderBy: { createdAt: "desc" }, take: 60, select }))
        .filter(o => isRealPaymentId(o.paymentId)).slice(0, 20);
  if (orderId && !orders.length)
    return NextResponse.json({ error: "订单不存在" }, { status: 404 });

  const results: any[] = [];
  for (const o of orders) {
    if (!isRealPaymentId(o.paymentId)) {
      results.push({ code: o.code, diffs: ["无真实 MP 支付ID（演示/未发起支付），无法在线核对"], action: "" });
      continue;
    }
    const pay = await fetchPaymentStatus(o.paymentId!);
    if (!pay) {
      results.push({ code: o.code, paymentId: o.paymentId, diffs: ["MP 查单失败（网络/支付ID不存在），请到 MP 后台人工核对"], action: "" });
      continue;
    }
    const diffs: string[] = [];
    let action = "";
    const mpAmount = Number(pay.transaction_amount) || 0;
    if (pay.external_reference && String(pay.external_reference) !== o.code)
      diffs.push(`外部引用不一致：MP=${pay.external_reference} 本地=${o.code}`);
    if (mpAmount > 0 && Math.abs(mpAmount - o.total) > 0.01)
      diffs.push(`金额不一致：MP=R$ ${mpAmount.toFixed(2)} 本地=R$ ${o.total.toFixed(2)}`);
    if (pay.status === "approved" && o.paymentStatus !== "paid") {
      diffs.push("MP 已批准到账，本地未标记已付款");
      const r = await syncOrderPayment(o, { source: "admin-reconcile", force: true, payment: pay });
      action = r.paid ? "已同步为已付款" : `同步未完成（${r.detail || r.mpStatus || "待人工核对"}）`;
    } else if ((pay.status === "refunded" || pay.status === "charged_back") && o.paymentStatus !== "refunded") {
      diffs.push(`MP 已${pay.status === "charged_back" ? "拒付" : "退款"}，本地未标记`);
      const r = await handleReversedPayment(o, pay, "admin-reconcile");
      action = r.reversed ? "已标记退款并冻结佣金" : "处理被拒（引用不一致），待人工核对";
    } else if (pay.status !== "approved" && o.paymentStatus === "paid") {
      diffs.push(`本地已付款但 MP 状态=${pay.mpStatus || pay.status}，请人工核对（勿重复发货/退款）`);
    }
    results.push({ code: o.code, paymentId: o.paymentId, localStatus: o.status,
      localPaymentStatus: o.paymentStatus, mpStatus: pay.mpStatus || pay.status,
      mpAmount: mpAmount || null, localTotal: o.total,
      diffs, action, ok: diffs.length === 0 });
  }
  await logOp(user, "admin.financeReconcile",
    `${orderId ? "单笔" : "批量"}对账 ${results.length} 笔，差异 ${results.filter(r => r.diffs.length).length} 笔`);
  return NextResponse.json({ ok: true, configured: true, mode: cfg.mode, results });
}

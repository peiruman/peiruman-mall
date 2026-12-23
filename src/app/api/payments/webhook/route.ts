import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { paymentConfig, verifyWebhookSignature, fetchPaymentStatus } from "@/lib/payment";
import { syncOrderPayment, handleReversedPayment } from "@/lib/paymentSync";
// Mercado Pago 回调：验签通过才处理；生产未配 secret 直接 503 不处理（防伪造回调激活订阅/改订单）。
// 订单到账另有 paymentSync 主动查单兜底（买家打开订单页轮询），验签失败拒绝不丢单。
// 日志透传：pm2 logs 搜 [MP webhook] 可见每次回调的 type/dataId/验签/查单结果（不打印密钥与签名）
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const dataId = String(body?.data?.id || new URL(req.url).searchParams.get("data.id") || "");
  const type = String(body?.type || body?.topic || "");
  const action = String(body?.action || "");
  const cfg = await paymentConfig();
  const signature = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  const isProd = process.env.NODE_ENV === "production";
  if (isProd && !cfg.webhookSecret) {
    console.error("[MP webhook] ⛔ 生产环境未配置 Webhook Secret，拒绝处理回调（请在后台支付配置填写 MP 应用的 Assinatura secreta）");
    return NextResponse.json({ ok: false, error: "webhook secret not configured" }, { status: 503 });
  }
  const ok = cfg.webhookSecret
    ? verifyWebhookSignature(cfg.webhookSecret, signature, requestId, dataId)
    : !isProd; // 非生产未配 secret 时放行便于本地演示，生产已在上方拦截
  console.info(`[MP webhook] 收到回调 type=${type || "?"} action=${action || "-"} dataId=${dataId || "(空)"} ` +
    `验签=${ok ? "通过" : "失败"} secret已配=${!!cfg.webhookSecret} signature头=${!!signature} requestId=${requestId || "(空)"}`);
  if (!ok) {
    console.error("[MP webhook] ⛔ 签名校验失败，拒绝处理（订单到账由主动查单兜底；请核对后台 Webhook Secret 与 MP 应用 Assinatura secreta 是否一致）");
    return NextResponse.json({ ok: false, error: "invalid signature" }, { status: 401 });
  }
  if (!dataId) {
    console.error("[MP webhook] 回调无 data.id，忽略。body=", JSON.stringify(body).slice(0, 500));
    return NextResponse.json({ ok: true, ignored: "no data.id" });
  }
  // 代理付费版订阅回调（MP preapproval）：授权成功激活；幂等——到期日只延长到
  // max(现到期, now+30天)，且到期已在 25 天后时不重复延长（同一订阅重复回调不叠加天数）。
  if (type.includes("preapproval") && cfg.configured) {
    const res = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(dataId)}`,
      { headers: { Authorization: `Bearer ${cfg.accessToken}` } });
    if (res.ok) {
      const sub = await res.json();
      const ref = String(sub.external_reference || "");
      console.info(`[MP webhook] preapproval=${dataId} status=${sub.status} ref=${ref}`);
      if (ref.startsWith("agent-plan:")) {
        const agentId = ref.slice("agent-plan:".length);
        if (sub.status === "authorized") {
          const agent = await db.agentProfile.findUnique({ where: { id: agentId },
            select: { planExpiresAt: true } });
          const now = Date.now();
          const currentExp = agent?.planExpiresAt ? new Date(agent.planExpiresAt).getTime() : 0;
          if (agent && currentExp <= now + 25 * 864e5) {
            const target = new Date(Math.max(currentExp, now + 30 * 864e5));
            // 条件更新防并发回调重复延长
            await db.agentProfile.updateMany({
              where: { id: agentId, OR: [{ planExpiresAt: null }, { planExpiresAt: { lte: new Date(now + 25 * 864e5) } }] },
              data: { plan: "paid", planStartedAt: new Date(), planExpiresAt: target, planSubscriptionId: dataId } });
          } else {
            console.info(`[MP webhook] preapproval=${dataId} 到期日已在25天后，跳过重复延长`);
            await db.agentProfile.updateMany({ where: { id: agentId, plan: { not: "paid" } },
              data: { plan: "paid", planSubscriptionId: dataId } });
          }
        }
        return NextResponse.json({ ok: true, subscription: sub.status });
      }
    } else {
      console.error(`[MP webhook] preapproval 查单失败 ${dataId} HTTP ${res.status}`);
    }
  }
  const pay = await fetchPaymentStatus(dataId);
  if (!pay) {
    // 查单失败返回 502 让 MP 重试回调；同时买家打开订单页也会主动查单同步
    console.error(`[MP webhook] 查单失败 dataId=${dataId}，返回502待 MP 重试`);
    return NextResponse.json({ ok: false, error: "fetch failed" }, { status: 502 });
  }
  const code = pay.external_reference;
  console.info(`[MP webhook] 查单 dataId=${dataId} MP状态=${pay.mpStatus || pay.status}` +
    `${pay.mpStatusDetail ? "/" + pay.mpStatusDetail : ""}${pay.txStatus ? ` tx=${pay.txStatus}` : ""} external_reference=${code || "(空)"}`);
  if (!code) {
    console.error(`[MP webhook] 查单无 external_reference dataId=${dataId}，无法匹配订单`);
    return NextResponse.json({ ok: true, ignored: "no external_reference" });
  }
  const order = await db.order.findUnique({ where: { code: String(code) } });
  if (!order) {
    console.error(`[MP webhook] 订单不存在 code=${code} dataId=${dataId}`);
    return NextResponse.json({ ok: true, ignored: "order not found" });
  }
  // MP 已退款/拒付：冻结佣金 + 订单标记（不走已付款同步）
  if (pay.status === "partially_refunded") {
    console.error(`[MP webhook] order=${order.code} MP部分退款，不标记全额已退款`);
    return NextResponse.json({ ok: true, order: order.code, detail: "partially_refunded" });
  }
  if (pay.status === "refunded" || pay.status === "charged_back") {
    const r = await handleReversedPayment(order, pay, "webhook");
    return NextResponse.json({ ok: true, order: order.code, reversed: r.reversed, detail: pay.status });
  }
  const r = await syncOrderPayment(order, { source: "webhook", force: true, payment: pay, paymentId: dataId });
  console.info(`[MP webhook] 同步结果 order=${order.code} paid=${r.paid} detail=${r.detail || "-"}`);
  // 支付失败/被拒回调：订单保持待付款 pending 可重试（不写原始 failed/cancelled 以免预留永不释放）
  // 佣金不在付款时放行：签收+7天退货期后才可提现
  return NextResponse.json({ ok: true, order: order.code, paid: r.paid, detail: r.detail });
}
export async function GET() { return NextResponse.json({ ok: true, service: "PEIRUMAN Mercado Pago webhook" }); }

// Mercado Pago 支付集成
// 配置来源：商家后台「支付与物流」填写（存 SiteSetting，密钥不回显）或 .env 预留；
// 未配置时演示模式（明确标注，不真实收款）。支持测试/正式切换、Pix/分期/boleto 开关。
import crypto from "crypto";
import { getSettings } from "@/lib/db";

export interface PaymentConfig {
  accessToken: string; publicKey: string; webhookSecret: string;
  mode: "test" | "live"; pix: boolean; card: boolean; boleto: boolean; configured: boolean; enabled: boolean; hasToken: boolean;
}
export async function paymentConfig(): Promise<PaymentConfig> {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const mode = (s.mpMode || process.env.MERCADO_PAGO_MODE || "test") === "live" ? "live" : "test";
  const accessToken = (mode === "live" ? s.mpAccessTokenLive : s.mpAccessTokenTest)
    || s.mpAccessToken || process.env.MERCADO_PAGO_ACCESS_TOKEN || "";
  const publicKey = (mode === "live" ? s.mpPublicKeyLive : s.mpPublicKeyTest)
    || s.mpPublicKey || process.env.MERCADO_PAGO_PUBLIC_KEY || "";
  return {
    accessToken, publicKey,
    webhookSecret: s.mpWebhookSecret || process.env.MERCADO_PAGO_WEBHOOK_SECRET || "",
    mode,
    pix: (s.mpPixEnabled ?? "1") !== "0",
    card: (s.mpCardEnabled ?? "1") !== "0",
    boleto: (s.mpBoletoEnabled ?? "1") !== "0",
    enabled: s.mpEnabled !== "0", hasToken: !!accessToken,
    configured: !!accessToken && s.mpEnabled !== "0",
  };
}
export const paymentConfigured = () => !!process.env.MERCADO_PAGO_ACCESS_TOKEN;

export async function createPayment(order: {
  code: string; total: number; method: string; installments: number;
  email: string; name: string; document?: string | null;
  cardToken?: string; paymentMethodId?: string; issuerId?: string; idempotencyKey?: string;
}) {
  const cfg = await paymentConfig();
  const enabled = order.method === "pix" ? cfg.pix : order.method === "card" ? cfg.card : cfg.boleto;
  if (!enabled) return { demo: false, id: "", status: "failed", error: "Método de pagamento desativado / 该付款方式已在后台关闭" };
  if (!cfg.configured) {
    // 生产环境未配置密钥：绝不演示批准（防卡支付假成功白拿货、Pix/boleto 假待付占库存扣钱包）
    if (process.env.NODE_ENV === "production")
      return { demo: false, id: "", status: "failed",
        error: "Pagamento indisponível: gateway não configurado / 支付未配置（Mercado Pago 密钥缺失），请联系商家，勿重复付款" };
    if (order.method === "card" && !order.cardToken)
      return { demo: true, id: "", status: "failed", error: "Cartão: preencha o formulário / 信用卡请填写卡表单（演示 token 化）" };
    return { demo: true, id: `DEMO-${order.code}`, status: order.method === "card" ? "approved" : "pending",
      message: "Pagamento em modo de demonstração: gateway ainda não configurado, nenhum valor foi cobrado. / 演示模式：未配置 Mercado Pago 密钥，未真实收款。" };
  }
  if (order.method === "card" && !order.cardToken)
    return { demo: false, id: "", status: "failed", error: "Cartão requer tokenização (Mercado Pago Bricks) / 信用卡需 Bricks token 化" };
  // Checkout Transparente 应用为 Orders API：必须 POST /v1/orders（旧 /v1/payments 会 400）
  const amount = order.total.toFixed(2);
  const paymentMethod = order.method === "pix" ? { id: "pix", type: "bank_transfer" }
    : order.method === "boleto" ? { id: "boleto", type: "ticket" }
    : { id: order.paymentMethodId || "visa", type: "credit_card", token: order.cardToken,
        installments: order.installments || 1 };
  // 官方 Pix 示例 payer 带 first_name；证件齐全时一并发送（CPF 11 位 / CNPJ 14 位）
  const [firstName, ...restName] = (order.name || "").trim().split(/\s+/).filter(Boolean);
  const docDigits = (order.document || "").replace(/\D/g, "");
  const payer: Record<string, unknown> = { email: order.email };
  if (firstName) payer.first_name = firstName;
  if (restName.length) payer.last_name = restName.join(" ");
  if (docDigits.length === 11 || docDigits.length === 14)
    payer.identification = { type: docDigits.length === 11 ? "CPF" : "CNPJ", number: docDigits };
  const res = await fetch("https://api.mercadopago.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": order.idempotencyKey || order.code,
    },
    body: JSON.stringify({
      type: "online",
      external_reference: order.code,
      total_amount: amount,
      expiration_time: "PT30M",
      payer,
      transactions: { payments: [{ amount, payment_method: paymentMethod }] },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    // 402 时订单可能已创建，失败原因在 transactions.payments[].status_detail / errors 明细里，全部透传
    const txDetails = (data?.transactions?.payments || []).flatMap((p: any) => [
      p?.status && `tx_status=${p.status}`,
      p?.status_detail && `tx_detail=${p.status_detail}`,
      ...(p?.errors || []).map((e: any) => e?.message || e?.code || JSON.stringify(e)),
    ]);
    const errDetails = (data?.errors || []).flatMap((e: any) => [
      e?.code && e?.message ? `${e.code}: ${e.message}` : e?.message || e?.code,
      ...(e?.details || []).map((d: any) => typeof d === "string" ? d : d?.message || d?.code || JSON.stringify(d)),
    ]);
    const detail = [...new Set([data?.message, ...errDetails, ...txDetails,
      data?.status_detail, data?.cause?.[0]?.description].filter(Boolean))].join("; ")
      || JSON.stringify(data).slice(0, 500);
    console.error("[MP orders]", res.status, detail, JSON.stringify(data).slice(0, 2000));
    return { demo: false, id: data?.id ? String(data.id) : "", status: "failed",
      error: `Pagamento recusado (${res.status}): ${detail} / 支付被拒绝：${detail}` };
  }
  const pay = data.transactions?.payments?.[0] || {};
  const pm = pay.payment_method || {};
  const approved = isApprovedMpPayment(data);
  return { demo: false, id: String(data.id), status: approved ? "approved" : "pending",
    qrCode: pm.qr_code, qrCodeBase64: pm.qr_code_base64,
    ticketUrl: pm.ticket_url || pm.redirect_url };
}

// Webhook 签名校验（Mercado Pago x-signature: ts=...,v1=hmac）
export function verifyWebhookSignature(secret: string, xSignature: string, xRequestId: string, dataId: string) {
  if (!secret) return false; // 无 secret 不算验签通过；生产由 webhook 路由直接 503，非生产由路由显式放行
  const parts = Object.fromEntries(xSignature.split(",").map(p => p.trim().split("=")));
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1)); } catch { return false; }
}
// Orders API 已付款判定：顶层或交易明细任一 processed/accredited/approved 都算到账
// （Pix 到账后顶层偶尔仍是 action_required，只看顶层会漏同步）
export function isApprovedMpPayment(data: any) {
  const txs = data?.transactions?.payments || [];
  return data?.status === "approved" || data?.status === "processed"
    || data?.status_detail === "accredited"
    || txs.some((t: any) => ["approved", "processed"].includes(t?.status) || t?.status_detail === "accredited");
}
export async function fetchPaymentStatus(paymentId: string) {
  const cfg = await paymentConfig();
  if (!cfg.configured) { console.error("[MP fetch] gateway não configurado / 未配置密钥，无法查单", paymentId); return null; }
  // Orders API 的 id 以 ORD 开头，查 /v1/orders；旧 payments 数字 id 兼容
  const isOrder = paymentId.startsWith("ORD");
  let res: Response;
  try {
    res = await fetch(`https://api.mercadopago.com/v1/${isOrder ? "orders" : "payments"}/${encodeURIComponent(paymentId)}`,
      { headers: { Authorization: `Bearer ${cfg.accessToken}` }, cache: "no-store" });
  } catch (e: any) {
    console.error("[MP fetch] erro de rede / 查单网络错误", paymentId, e?.message || e);
    return null;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("[MP fetch]查单失败", paymentId, res.status,
      data?.message || data?.error || JSON.stringify(data).slice(0, 500));
    return null;
  }
  const tx = data?.transactions?.payments?.[0] || {};
  const approved = isApprovedMpPayment(data);
  // 退款/拒付优先于 approved：已到账后被退/拒付的单不能再同步成已付款
  const rawStates = [data.status, data.status_detail, tx.status, tx.status_detail].map(x => String(x || "").toLowerCase());
  const reversed = rawStates.some(x => x.includes("charged_back") || x.includes("chargeback")) ? "charged_back"
    : rawStates.some(x => x.includes("partially_refunded") || x.includes("partial_refund")) ? "partially_refunded"
    : rawStates.some(x => x.includes("refunded")) ? "refunded" : null;
  return { ...data,
    status: reversed || (approved ? "approved" : data.status),
    mpStatus: data.status, mpStatusDetail: data.status_detail,
    txStatus: tx.status, txStatusDetail: tx.status_detail,
    transaction_amount: Number(data.total_amount ?? tx.amount ?? data.transaction_amount) || undefined };
}

// 真实退款：Orders API POST /v1/orders/{id}/refund（全额空 body；部分带 transactions id+amount）
// 旧 Payments 数字 id 走 /v1/payments/{id}/refunds。
// 铁律：只有 MP 明确返回退款成功状态才 ok:true；HTTP 200 但状态 pending/failed 不得标已退款；
// 失败/处理中返回 error/pending，调用方不得改本地状态为已退款（2026-12-22 假成功事故修复）。
export type RefundResult = {
  ok: boolean; demo: boolean; pending?: boolean; alreadyRefunded?: boolean;
  status?: string; statusDetail?: string; refundId?: string; amount?: number;
  mode?: string; message?: string; error?: string;
};
const REFUND_OK = ["refunded", "processed", "approved", "accredited", "completed", "success"];
const REFUND_PENDING = ["pending", "in_process", "in_mediation", "action_required", "processing", "created", "authorized"];
const REFUND_FAILED = ["failed", "rejected", "cancelled", "canceled", "error", "denied", "expired"];
function classifyRefundState(states: string[]): "ok" | "pending" | "failed" | "unknown" {
  const joined = states.map(x => String(x || "").toLowerCase()).filter(Boolean);
  if (joined.some(x => REFUND_FAILED.some(k => x === k || x.includes(k)))) return "failed";
  if (joined.some(x => x.includes("refunded") && !x.includes("partial"))) return "ok";
  if (joined.some(x => REFUND_OK.includes(x))) return "ok";
  if (joined.some(x => REFUND_PENDING.some(k => x === k || x.includes(k)))) return "pending";
  return "unknown";
}
export async function refundPayment(paymentId: string, amount: number, orderTotal: number, idempotencyKey: string): Promise<RefundResult> {
  const cfg = await paymentConfig();
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) return { ok: false, demo: false, error: "退款金额必须大于0 / Valor de reembolso inválido" };
  if (orderTotal > 0 && amt > orderTotal + 0.01)
    return { ok: false, demo: false, error: `退款金额 R$${amt.toFixed(2)} 超过 MP 实付 R$${orderTotal.toFixed(2)}，已拦截 / Reembolso maior que o valor pago` };
  if (paymentId.startsWith("WALLET-") || paymentId.startsWith("GIFTCARD-"))
    return { ok: true, demo: false, status: "wallet_restored", amount: amt,
      message: "钱包/礼品卡全额抵扣，无 MP 收款可退（余额已另行恢复）" };
  if (!paymentId || paymentId.startsWith("DEMO-")) {
    // 生产环境 DEMO/无支付ID 不假成功：无法证明未真实收款时必须人工核对
    if (process.env.NODE_ENV === "production")
      return { ok: false, demo: true, error: "Pedido sem pagamento Mercado Pago identificável; confira manualmente antes de reembolsar / 生产环境该单无可识别的 MP 支付ID（演示单或数据异常），不能假装退款成功，请人工核对收款后再处理" };
    return { ok: true, demo: true, status: "demo", amount: amt, message: "演示订单无真实收款，未调用 MP / Pedido demo, sem cobrança real" };
  }
  if (!cfg.configured)
    return { ok: false, demo: false, error: "Mercado Pago 未配置密钥，无法退款（未改订单状态） / Gateway não configurado" };
  const isOrder = paymentId.startsWith("ORD");
  let url: string, body: any = {};
  if (isOrder) {
    url = `https://api.mercadopago.com/v1/orders/${encodeURIComponent(paymentId)}/refund`;
    if (amt < orderTotal - 0.01) { // 部分退款需交易 id
      const st: any = await fetchPaymentStatus(paymentId);
      const txId = st?.transactions?.payments?.[0]?.id;
      if (!txId) return { ok: false, demo: false, error: "查不到 MP 交易 id，无法部分退款 / Transação não encontrada" };
      body = { transactions: [{ id: txId, amount: amt.toFixed(2) }] };
    }
  } else {
    url = `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}/refunds`;
    if (amt < orderTotal - 0.01) body = { amount: amt };
  }
  let res: Response;
  try {
    res = await fetch(url, { method: "POST",
      headers: { Authorization: `Bearer ${cfg.accessToken}`, "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body) });
  } catch (e: any) {
    console.error("[MP refund] 网络错误（未确认退款，勿标成功）", paymentId, amt, cfg.mode, e?.message || e);
    return { ok: false, demo: false, mode: cfg.mode, error: `退款网络错误，MP未确认（订单状态未改，请核对MP后台后再重试）：${e?.message || e} / Erro de rede no reembolso` };
  }
  const data = await res.json().catch(() => ({}));
  const refundTx = data?.transactions?.refunds?.[0] || data?.refund || {};
  const refundId = refundTx?.id ? String(refundTx.id) : data?.id && !isOrder ? String(data.id) : undefined;
  const states = [refundTx?.status, refundTx?.status_detail, data?.status, data?.status_detail];
  const status = String(refundTx?.status || data?.status || "");
  const statusDetail = String(refundTx?.status_detail || data?.status_detail || "");
  const detail = [...new Set([data?.message,
    ...(data?.errors || []).map((e: any) => e?.code && e?.message ? `${e.code}: ${e.message}` : e?.message || e?.code),
    data?.errorKey, data?.cause?.[0]?.description].filter(Boolean))].join("; ")
    || JSON.stringify(data).slice(0, 500);
  if (!res.ok) {
    if (/already_refunded|already refunded|already been refunded/i.test(detail)) {
      // 不凭报错文案假成功：回查 MP，确认真已退款才算成功
      const st: any = await fetchPaymentStatus(paymentId).catch(() => null);
      if (st?.status === "refunded" || st?.status === "partially_refunded") {
        console.log("[MP refund] MP确认已退过", paymentId, amt, st.status);
        return { ok: true, demo: false, alreadyRefunded: true, status: st.status, amount: amt, mode: cfg.mode, message: detail };
      }
      console.error("[MP refund] MP称已退但回查未确认", paymentId, res.status, detail, "查单状态=", st?.status || "无");
      return { ok: false, demo: false, mode: cfg.mode,
        error: `Mercado Pago 返回已退款但回查状态未确认（${st?.status || "查不到"}），未标记成功，请到 MP 后台核对：${detail}` };
    }
    console.error("[MP refund] 失败", res.status, paymentId, amt, cfg.mode, detail, JSON.stringify(data).slice(0, 2000));
    return { ok: false, demo: false, mode: cfg.mode, status, statusDetail,
      error: `Mercado Pago 退款失败 (${res.status})，钱未退、订单状态未改：${detail} / Reembolso recusado: ${detail}` };
  }
  const cls = classifyRefundState(states);
  if (cls === "failed") {
    console.error("[MP refund] HTTP成功但退款状态失败", paymentId, amt, cfg.mode, status, statusDetail, JSON.stringify(data).slice(0, 2000));
    return { ok: false, demo: false, mode: cfg.mode, status, statusDetail, refundId, amount: amt,
      error: `Mercado Pago 退款状态为 ${status}${statusDetail ? "/" + statusDetail : ""}，钱未退、订单状态未改 / Reembolso não concluído` };
  }
  if (cls === "pending" || cls === "unknown") {
    // 处理中/状态不明：不标已退款，等 webhook/回查确认后再处理，避免假成功与重复退款
    console.error("[MP refund] 处理中/状态不明（未标成功）", paymentId, amt, cfg.mode, status, statusDetail, "refundId=", refundId || "-");
    return { ok: false, pending: true, demo: false, mode: cfg.mode, status: status || "unknown", statusDetail, refundId, amount: amt,
      error: `Mercado Pago 退款处理中（状态 ${status || "未知"}${statusDetail ? "/" + statusDetail : ""}），钱尚未确认退回，订单未标记已退款，请稍后在 MP 后台核对，不要重复点退款 / Reembolso em processamento` };
  }
  console.log("[MP refund] ✅ 成功", paymentId, amt, cfg.mode, status, statusDetail, "refundId=", refundId || "-");
  return { ok: true, demo: false, status, statusDetail, refundId, amount: amt, mode: cfg.mode };
}

// 订单通知模板（邮件/WhatsApp）：后台「系统设置-通知模板」可改，占位符 {code} {total} {tracking} {name}
// 未配置 WhatsApp API/邮件服务时记录站内通知并生成 wa.me 链接，不假装已发送
import { db, getSettings } from "./db";
import { sendWhatsAppNotification } from "./marketing";
import { sendMail, mailTemplate, siteBase } from "./mail";
const DEFAULTS: Record<string, string> = {
  tplOrderCreated: "Olá {name}! Pedido {code} criado na PEIRUMAN · Total {total}. Pague para confirmarmos o envio. / 订单 {code} 已创建，请付款确认。",
  tplOrderShipped: "Seu pedido {code} foi enviado! Rastreio: {tracking}. / 订单 {code} 已发货，物流单号 {tracking}。",
  tplOrderDelivered: "Pedido {code} entregue. Obrigado pela compra! Troca em até 7 dias. / 订单 {code} 已送达，7天内可退换。",
  tplReturnUpdate: "Devolução do pedido {code} atualizada. Acompanhe na página do pedido. / 订单 {code} 退货状态已更新。",
  tplOrderPaid: "Pagamento confirmado! Pedido {code} · {total}. Já estamos preparando seu envio. / 付款成功！订单 {code} · {total}，正在备货。",
  tplReturnApproved: "Devolução do pedido {code} aprovada. Veja as instruções na página do pedido. / 订单 {code} 退货审核通过，请看订单页寄回说明。",
  tplReturnRejected: "Devolução do pedido {code} não aprovada. Veja o motivo na página do pedido. / 订单 {code} 退货审核未通过，原因见订单页。",
  tplRefundDone: "Reembolso de {total} do pedido {code} confirmado e enviado à forma de pagamento original. / 订单 {code} 退款 {total} 已确认，原路退回，请查收。",
  tplWithdrawalPaid: "Saque de {total} pago via Pix. Confira sua conta. / 提现 {total} 已通过 Pix 打款，请查收。",
  tplWithdrawalRejected: "Saque de {total} não aprovado; o valor voltou à sua carteira. / 提现 {total} 未通过，金额已退回钱包。",
};
export async function renderTemplate(key: string, vars: Record<string, string>) {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  let text = s[key] || DEFAULTS[key] || "";
  for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
  return text;
}
const EVENT: Record<string, [string, string, string]> = {
  tplOrderCreated: ["order_created", "Pedido criado", "订单已创建"],
  tplOrderPaid: ["order_paid", "Pagamento confirmado", "付款成功"],
  tplOrderShipped: ["shipped", "Pedido enviado", "订单已发货"],
  tplOrderDelivered: ["delivered", "Pedido entregue", "订单已签收"],
  tplReturnUpdate: ["return_review", "Devolução atualizada", "退货状态更新"],
  tplReturnApproved: ["return_approved", "Devolução aprovada", "退货审核通过"],
  tplReturnRejected: ["return_rejected", "Devolução não aprovada", "退货审核未通过"],
  tplRefundDone: ["refund_done", "Reembolso confirmado", "退款已到账"],
  tplWithdrawalPaid: ["withdrawal_paid", "Saque pago", "提现已打款"],
  tplWithdrawalRejected: ["withdrawal_rejected", "Saque não aprovado", "提现未通过"],
};
// 通用个人通知：站内通知中心 + 邮件（SMTP未配进演示发件箱标注）+ WhatsApp（配了才真发）
export async function notifyPerson(p: { userId?: string | null; email?: string | null; phone?: string | null },
  key: string, vars: Record<string, string> = {}, link = "/conta?tab=notificacoes") {
  const [type, titlePt, titleZh] = EVENT[key] || [key, "Atualização PEIRUMAN", "PEIRUMAN 通知"];
  const text = await renderTemplate(key, vars);
  const email = String(p.email || "").toLowerCase();
  await db.notification.create({ data: { audience: "customer", userId: p.userId || null, email, type, link,
    titlePt: `${titlePt}${vars.code ? " " + vars.code : ""}`, titleZh: `${titleZh}${vars.code ? " " + vars.code : ""}`,
    bodyPt: text, bodyZh: text } }).catch(() => {});
  let mail: any = null;
  if (email) {
    const base = await siteBase().catch(() => "https://peiruman.com.br");
    mail = await sendMail(email, `${titlePt} PEIRUMAN / ${titleZh}`,
      mailTemplate(`${titlePt} / ${titleZh}`, text.replace(/</g, "&lt;"), base + link, "Ver detalhes / 查看详情"), type).catch(() => null);
  }
  let wa = false;
  if (p.phone) { const r: any = await sendWhatsAppNotification(p.phone, text).catch(() => null); wa = !!r?.ok; }
  await db.notification.create({ data: { audience: "admin", titlePt: `Notificação ${type} ${vars.code || email}`,
    titleZh: `客户通知 ${vars.code || email}`, bodyPt: text,
    bodyZh: `站内通知✓ · 邮件${mail ? (mail.demo ? "已进演示发件箱（SMTP未配置，未真发）" : mail.ok ? "已发送" : "发送失败") : "无邮箱"} · WhatsApp${wa ? "已发送" : "未配置/未发送"}` } }).catch(() => {});
  return { text, mail, wa };
}
export async function notifyCustomer(order: any, key: string, extra: Record<string, string> = {}) {
  return notifyPerson({ userId: order.userId, email: order.customerEmail, phone: order.customerPhone }, key,
    { code: order.code, name: order.customerName || "", total: `R$ ${Number(extra.amount ?? order.total ?? 0).toFixed(2)}`,
      tracking: order.trackingCode || "", ...extra }, `/conta/pedido/${order.code}`);
}

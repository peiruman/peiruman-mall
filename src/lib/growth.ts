// 对照 Shopify/Nuvemshop/VTEX 后台补缺：弃购挽回 / 草稿订单 / 礼品卡 / 客户分群标签 / 自动化规则
import crypto from "crypto";
import { db, getSettings } from "./db";
import { sendMail, mailTemplate, siteBase } from "./mail";
import { sendWhatsAppNotification } from "./marketing";

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const newToken = () => crypto.randomBytes(24).toString("base64url");
export function giftCardCode() {
  const seg = () => crypto.randomBytes(2).toString("hex").toUpperCase();
  return `GIFT-${seg()}${seg().slice(0, 2)}-${seg()}${seg().slice(0, 2)}`;
}
// 按服务端现价校验购物车条目（防前端改价），返回规范化条目+小计
export async function normalizeItems(raw: any[]) {
  const items: any[] = []; let subtotal = 0;
  for (const i of (Array.isArray(raw) ? raw : []).slice(0, 50)) {
    const qty = Math.min(999, Math.max(1, parseInt(i.qty) || 1));
    const p = await db.product.findUnique({ where: { id: String(i.productId || "") } });
    if (!p || !p.active) continue;
    let price = p.price, variantName = i.variantName || undefined;
    if (i.variantId) {
      const v = await db.productVariant.findUnique({ where: { id: String(i.variantId) } });
      if (v && v.productId === p.id) { price = v.price; variantName = variantName || v.namePt; }
    }
    items.push({ productId: p.id, variantId: i.variantId || undefined, qty, name: p.namePt, price,
      slug: p.slug, imageUrl: p.imageUrl, color: i.color || undefined, size: i.size || undefined,
      variantName, agentSlug: i.agentSlug || undefined, channel: i.channel || undefined });
    subtotal += price * qty;
  }
  return { items, subtotal: round2(subtotal) };
}

// ---------- 弃购购物车 ----------
export async function captureAbandonedCart(b: any) {
  const email = String(b.email || "").trim().toLowerCase();
  const phone = String(b.phone || "").replace(/\D/g, "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && phone.length < 10) return null;
  const { items, subtotal } = await normalizeItems(b.items || []);
  if (!items.length) return null;
  const agentSlug = items.find(i => i.agentSlug)?.agentSlug || null;
  // 同邮箱/电话的 open 记录更新，不重复建
  const existed = await db.abandonedCart.findFirst({
    where: { status: { in: ["open", "reminded"] }, OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] },
    orderBy: { updatedAt: "desc" } });
  if (existed) return db.abandonedCart.update({ where: { id: existed.id },
    data: { email: email || existed.email, phone: phone || existed.phone, name: String(b.name || existed.name).slice(0, 80),
      itemsJson: JSON.stringify(items), subtotal, agentSlug } });
  return db.abandonedCart.create({ data: { token: newToken(), email, phone,
    name: String(b.name || "").slice(0, 80), itemsJson: JSON.stringify(items), subtotal, agentSlug } });
}
export async function remindAbandonedCart(id: string) {
  const cart = await db.abandonedCart.findUnique({ where: { id } });
  if (!cart || !["open", "reminded"].includes(cart.status)) return { ok: false, error: "Carrinho não recuperável / 该弃购记录不可挽回" };
  const base = await siteBase();
  const link = `${base}/recuperar/${cart.token}`;
  const items = JSON.parse(cart.itemsJson || "[]");
  const list = items.map((i: any) => `${i.qty}x ${i.name}`).join(", ");
  const text = `Olá${cart.name ? " " + cart.name : ""}! Você deixou itens no carrinho da PEIRUMAN: ${list} (R$ ${cart.subtotal.toFixed(2)}). Finalize aqui: ${link} / 您购物车还有商品未付款，点击链接继续结账。`;
  let emailDemo = false, waSent = false;
  if (cart.email) {
    const r = await sendMail(cart.email, "Seu carrinho PEIRUMAN está esperando / 您的购物车还在等您",
      mailTemplate("Finalize sua compra", text, link, "Voltar ao carrinho"), "abandoned_cart", link);
    emailDemo = !!r.demo;
  }
  if (cart.phone) {
    const r: any = await sendWhatsAppNotification(cart.phone, text).catch(() => null);
    waSent = !!r?.ok;
  }
  await db.abandonedCart.update({ where: { id },
    data: { status: "reminded", remindCount: { increment: 1 }, lastRemindedAt: new Date() } });
  const waLink = cart.phone ? `https://wa.me/${cart.phone.startsWith("55") ? cart.phone : "55" + cart.phone}?text=${encodeURIComponent(text)}` : null;
  return { ok: true, link, waLink, emailDemo, waSent,
    note: emailDemo ? "SMTP 未配置：邮件进演示发件箱，WhatsApp 用链接手动发" : undefined };
}

// ---------- 草稿订单 ----------
export async function createDraftOrder(b: any, createdBy = "admin") {
  const { items, subtotal } = await normalizeItems(b.items || []);
  if (!items.length) throw new Error("Selecione ao menos um produto / 请至少选一件产品");
  const discount = Math.min(subtotal, Math.max(0, parseFloat(b.discount) || 0));
  const code = "DR" + Date.now().toString(36).toUpperCase() + require("crypto").randomBytes(4).toString("hex").toUpperCase();
  const days = Math.min(30, Math.max(1, parseInt(b.expiresDays) || 7));
  return db.draftOrder.create({ data: { code, token: newToken(),
    customerName: String(b.customerName || "").slice(0, 80),
    customerEmail: String(b.customerEmail || "").trim().toLowerCase(),
    customerPhone: String(b.customerPhone || "").replace(/\D/g, ""),
    itemsJson: JSON.stringify(items), subtotal, discount,
    note: String(b.note || "").slice(0, 300), agentSlug: b.agentSlug || items.find(i => i.agentSlug)?.agentSlug || null,
    expiresAt: new Date(Date.now() + days * 86400e3), createdBy } });
}
export async function sendDraftOrder(id: string) {
  const d = await db.draftOrder.findUnique({ where: { id } });
  if (!d || !["draft", "sent"].includes(d.status)) return { ok: false, error: "Rascunho não enviável / 草稿不可发送" };
  const base = await siteBase();
  const link = `${base}/pagar/${d.token}`;
  const total = round2(d.subtotal - d.discount);
  const text = `Olá${d.customerName ? " " + d.customerName : ""}! Seu pedido PEIRUMAN ${d.code} está pronto: R$ ${total.toFixed(2)}. Pague aqui: ${link} / 您的订单已备好，点击链接付款。`;
  let emailDemo = false, waSent = false;
  if (d.customerEmail) {
    const r = await sendMail(d.customerEmail, `Pedido PEIRUMAN ${d.code} — link de pagamento`,
      mailTemplate("Link de pagamento", text, link, "Pagar agora"), "draft_order", link);
    emailDemo = !!r.demo;
  }
  if (d.customerPhone) {
    const r: any = await sendWhatsAppNotification(d.customerPhone, text).catch(() => null);
    waSent = !!r?.ok;
  }
  await db.draftOrder.update({ where: { id }, data: { status: "sent" } });
  const waLink = d.customerPhone ? `https://wa.me/${d.customerPhone.startsWith("55") ? d.customerPhone : "55" + d.customerPhone}?text=${encodeURIComponent(text)}` : null;
  return { ok: true, link, waLink, emailDemo, waSent };
}

// ---------- 礼品卡 ----------
export async function issueGiftCard(b: any, createdBy = "admin") {
  const amount = round2(parseFloat(b.amount) || 0);
  if (!(amount > 0) || amount > 100000) throw new Error("Valor inválido / 金额无效");
  let code = giftCardCode();
  while (await db.giftCard.findUnique({ where: { code } })) code = giftCardCode();
  const card = await db.giftCard.create({ data: { code, initialBalance: amount, balance: amount,
    recipientName: String(b.recipientName || "").slice(0, 80),
    recipientEmail: String(b.recipientEmail || "").trim().toLowerCase(),
    message: String(b.message || "").slice(0, 300),
    expiresAt: b.expiresAt ? new Date(b.expiresAt) : null, createdBy } });
  await db.giftCardTx.create({ data: { giftCardId: card.id, amount, type: "issue", ref: createdBy } });
  if (card.recipientEmail) {
    const base = await siteBase();
    await sendMail(card.recipientEmail, "Você ganhou um vale-presente PEIRUMAN / 您收到一张礼品卡",
      mailTemplate("Vale-presente", `Código: <b>${code}</b> · Saldo: R$ ${amount.toFixed(2)}${card.message ? "<br/>" + card.message : ""}`,
        base, "Comprar na PEIRUMAN"), "gift_card").catch(() => {});
  }
  return card;
}
export async function checkGiftCard(codeRaw: string) {
  const code = String(codeRaw || "").trim().toUpperCase();
  const card = await db.giftCard.findUnique({ where: { code } });
  if (!card) return { ok: false, error: "Vale-presente não encontrado / 礼品卡不存在" };
  if (card.status !== "active") return { ok: false, error: "Vale-presente desativado / 礼品卡已停用" };
  if (card.expiresAt && card.expiresAt < new Date()) return { ok: false, error: "Vale-presente expirado / 礼品卡已过期" };
  if (card.balance <= 0) return { ok: false, error: "Saldo zerado / 礼品卡余额为零" };
  return { ok: true, code: card.code, balance: card.balance };
}
// 原子扣减：余额不足/并发时返回实际扣减 0，调用方须校验
export async function redeemGiftCard(codeRaw: string, want: number, ref: string) {
  // 条件更新原子扣减；并发被扣后按最新余额重算再试（不超扣、不误拒仍有余额的卡）
  for (let attempt = 0; attempt < 3; attempt++) {
    const chk = await checkGiftCard(codeRaw);
    if (!chk.ok) return { ok: false, used: 0, error: chk.error };
    const used = round2(Math.min(want, chk.balance!));
    if (used <= 0) return { ok: true, used: 0, code: chk.code };
    const upd = await db.giftCard.updateMany({ where: { code: chk.code, status: "active", balance: { gte: used } },
      data: { balance: { decrement: used } } });
    if (!upd.count) continue;
    const card = await db.giftCard.findUnique({ where: { code: chk.code } });
    if (card && card.balance <= 0)
      await db.giftCard.updateMany({ where: { id: card.id, status: "active", balance: { lte: 0 } }, data: { status: "used" } });
    await db.giftCardTx.create({ data: { giftCardId: card!.id, amount: -used, type: "redeem", ref } });
    return { ok: true, used, code: chk.code, balanceAfter: card!.balance };
  }
  return { ok: false, used: 0, error: "Saldo insuficiente / 礼品卡余额不足，请重试" };
}

// ---------- 客户分群 ----------
export async function customerAggregates() {
  const orders = await db.order.findMany({ orderBy: { createdAt: "desc" } });
  const map = new Map<string, any>();
  for (const o of orders) {
    const key = (o.customerEmail || "").toLowerCase(); if (!key) continue;
    const c = map.get(key) || { email: key, name: o.customerName, phone: o.customerPhone || "",
      orders: 0, paidOrders: 0, spent: 0, lastOrderAt: o.createdAt };
    c.orders++;
    if (["paid", "shipped", "delivered"].includes(o.status)) { c.paidOrders++; c.spent = round2(c.spent + o.total); }
    map.set(key, c);
  }
  const tags = await db.customerTag.findMany();
  for (const t of tags) { const c = map.get(t.email); if (c) (c.tags ||= []).push(t.tag); }
  for (const c of map.values()) c.tags ||= [];
  return [...map.values()];
}
export function segmentMembers(seg: any, customers: any[]) {
  const since = seg.lastOrderDays > 0 ? Date.now() - seg.lastOrderDays * 86400e3 : 0;
  return customers.filter(c => c.spent >= (seg.minSpent || 0) && c.paidOrders >= (seg.minOrders || 0)
    && (!seg.tag || c.tags.includes(seg.tag))
    && (!since || new Date(c.lastOrderAt).getTime() >= since));
}

// ---------- 自动化规则 ----------
const DEFAULT_RULES = [
  { key: "low_stock", namePt: "Alerta de estoque baixo", nameZh: "低库存提醒", threshold: 10 },
  { key: "high_value", namePt: "Marcar pedidos de alto valor", nameZh: "高额订单标记", threshold: 500 },
  { key: "unpaid_timeout", namePt: "Lembrete de pedido não pago", nameZh: "超时未付提醒", threshold: 60 },
];
export async function ensureAutomationRules() {
  for (const r of DEFAULT_RULES)
    await db.automationRule.upsert({ where: { key: r.key }, update: {}, create: r });
  return db.automationRule.findMany({ orderBy: { key: "asc" } });
}
async function logAutomation(ruleKey: string, detail: string, ref = "") {
  // 同规则同 ref 24h 内不重复刷日志/通知
  const recent = await db.automationLog.findFirst({ where: { ruleKey, ref,
    createdAt: { gte: new Date(Date.now() - 86400e3) } } });
  if (recent) return false;
  await db.automationLog.create({ data: { ruleKey, detail, ref } });
  return true;
}
export async function runAutomations() {
  const rules = await ensureAutomationRules();
  const out: any = { lowStock: 0, highValue: 0, unpaidReminded: 0 };
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.key === "low_stock") {
      const variants = await db.productVariant.findMany({ where: { active: true, stock: { lte: rule.threshold } },
        include: { product: { select: { namePt: true, active: true } } }, take: 100 });
      const products = await db.product.findMany({ where: { active: true, stock: { lte: rule.threshold },
        variants: { none: {} } }, take: 100 });
      const hits = [
        ...variants.filter(v => v.product.active).map(v => ({ ref: v.skuCode, detail: `${v.product.namePt} ${v.namePt} 库存 ${v.stock}（阈值 ${rule.threshold}）` })),
        ...products.map(p => ({ ref: p.slug, detail: `${p.namePt} 库存 ${p.stock}（阈值 ${rule.threshold}）` }))];
      for (const h of hits) if (await logAutomation(rule.key, h.detail, h.ref)) out.lowStock++;
      if (out.lowStock) await db.notification.create({ data: { audience: "admin",
        titlePt: "Estoque baixo", titleZh: "低库存提醒",
        bodyPt: `${hits.length} itens abaixo do limite`, bodyZh: hits.slice(0, 5).map(h => h.detail).join("；") } }).catch(() => {});
    }
    if (rule.key === "high_value") {
      const orders = await db.order.findMany({ where: { total: { gte: rule.threshold }, flagHighValue: false,
        status: { notIn: ["cancelled", "refunded"] } }, take: 100 });
      for (const o of orders) {
        await db.order.update({ where: { id: o.id }, data: { flagHighValue: true } });
        await logAutomation(rule.key, `订单 ${o.code} R$ ${o.total.toFixed(2)} 已标记高额`, o.code);
        out.highValue++;
      }
      if (out.highValue) await db.notification.create({ data: { audience: "admin",
        titlePt: "Pedidos de alto valor", titleZh: "高额订单标记",
        bodyPt: `${out.highValue} pedidos marcados`, bodyZh: `${out.highValue} 笔订单已标记高额，请优先处理` } }).catch(() => {});
    }
    if (rule.key === "unpaid_timeout") {
      const since = new Date(Date.now() - rule.threshold * 60000);
      const orders = await db.order.findMany({ where: { paymentStatus: "pending", status: "created",
        createdAt: { lte: since } }, take: 50 });
      const base = await siteBase();
      for (const o of orders) {
        if (!(await logAutomation(rule.key, `订单 ${o.code} 超时未付已提醒`, o.code))) continue;
        const text = `Olá ${o.customerName}! Seu pedido PEIRUMAN ${o.code} (R$ ${o.total.toFixed(2)}) aguarda pagamento. Acompanhe: ${base}/pedido / 订单待付款，请尽快完成。`;
        if (o.customerEmail) await sendMail(o.customerEmail, `Pedido ${o.code} aguardando pagamento`,
          mailTemplate("Pagamento pendente", text, `${base}/pedido`, "Ver pedido"), "unpaid_reminder").catch(() => {});
        if (o.customerPhone) await sendWhatsAppNotification(o.customerPhone, text).catch(() => null);
        out.unpaidReminded++;
      }
    }
    await db.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date() } });
  }
  return out;
}
export async function cronSecretOk(req: Request) {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const secret = s.cronSecret || process.env.CRON_SECRET || "";
  if (!secret) return false;
  return req.headers.get("x-cron-secret") === secret;
}

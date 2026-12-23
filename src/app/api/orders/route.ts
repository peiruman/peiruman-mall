import { NextResponse } from "next/server";
import { planSettings, hasPaidBenefits } from "@/lib/agentPlan";
import crypto from "crypto";
import { db, getSettings } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { createPayment, paymentConfig } from "@/lib/payment";
import { releaseExpiredReservations, paymentTimeoutMinutes } from "@/lib/reservations";
import { notifyCustomer } from "@/lib/notify";
import { adjustStock } from "@/lib/inventory";
import { computeQuote, quoteSnapshot, QuoteError } from "@/lib/orderQuote";
import { ruleSettings } from "@/lib/rules";
import { assessOrderRisk, agentPenalized } from "@/lib/risk";
import { redeemGiftCard } from "@/lib/growth";
import { validateDocument } from "@/lib/identity";
import { validateBrPhone, botSignals } from "@/lib/captcha";
import { mailConfig } from "@/lib/mail";
import { round2, subMoney, mulRate, sumMoney } from "@/lib/money";
import { sensitivePair, plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
function requestHash(b: any) {
  const canon = { items: (b.items || []).map((i: any) => [i.productId, i.variantId || "", i.qty, i.agentSlug || ""]).sort(),
    email: String(b.form?.email || "").toLowerCase(), cep: b.form?.cep || "", method: b.method,
    coupon: b.couponCode || "", installments: b.installments || 1 };
  return crypto.createHash("sha256").update(JSON.stringify(canon)).digest("hex");
}
export async function POST(req: Request) {
  const b = await req.json();
  const items = b.items || [];
  if (!items.length) return NextResponse.json({ error: "Carrinho vazio" }, { status: 400 });
  const f = b.form || {}; f.email = String(f.email || "").trim().toLowerCase(); b.form = f;
  const UF = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
  if (!f.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email) || String(f.cep||"").replace(/\D/g,"").length !== 8 || !UF.includes(String(f.uf||"").toUpperCase()) || !f.street || !f.number || !f.city)
    return NextResponse.json({ error: "Confira nome, e-mail, CEP, endereço e UF / 请检查姓名、邮箱、邮编、地址" }, { status: 400 });
  b.installments = Math.min(12, Math.max(1, parseInt(b.installments) || 1));
  const rules = await ruleSettings();
  if (rules.pauseOrders)
    return NextResponse.json({ error: `${rules.maintenanceNoticePt} / ${rules.maintenanceNoticeZh}`, code: "PAUSED" }, { status: 503 });
  // 幂等：同 clientRequestId + 同参数返回原订单；同键改参数拒绝（防双击/网络重试重复下单扣库存）
  const clientRequestId = b.clientRequestId ? String(b.clientRequestId).slice(0, 80) : null;
  const hash = requestHash(b);
  if (clientRequestId) {
    const existed = await db.order.findUnique({ where: { clientRequestId } });
    if (existed) {
      if (existed.requestHash !== hash)
        return NextResponse.json({ error: "Requisição repetida com dados diferentes / 相同请求号参数已变化，请刷新后重新下单", code: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
      return NextResponse.json({ ok: true, code: existed.code, total: existed.total, idempotent: true,
        payment: { id: existed.paymentId || "", status: existed.paymentStatus, demo: (existed.paymentId || "").startsWith("DEMO-") },
        reservedUntil: existed.reservedUntil });
    }
  }
  await releaseExpiredReservations().catch(() => {});
  const payCfg = await paymentConfig();
  const methodEnabled = b.method === "pix" ? payCfg.pix : b.method === "card" ? payCfg.card : payCfg.boleto;
  if (!methodEnabled) return NextResponse.json({ error: "Método de pagamento desativado / 该付款方式已关闭，请换一种" }, { status: 400 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Faça login para finalizar a compra / 请先登录再结账", code: "LOGIN_REQUIRED" }, { status: 401 });
  // 防虚假订单：下单邮箱锁定为账户邮箱；CPF 必填校验；WhatsApp 必填
  f.email = user.email;
  if (botSignals(b)) return NextResponse.json({ error: "Verificação falhou / 人机验证失败，请刷新重试", code: "BOT" }, { status: 400 });
  const docDigits = String(f.document || plainSensitive((user as any).document, SENSITIVE_CONTEXTS.userDocument) || "").replace(/\D/g, "");
  const docCheck = validateDocument(docDigits.length === 14 ? "cnpj" : "cpf", docDigits);
  if (!docCheck.ok) return NextResponse.json({ error: "CPF/CNPJ obrigatório e válido para emitir NF-e / 必须填写正确的 CPF/CNPJ（开票需要）", code: "DOCUMENT" }, { status: 400 });
  f.document = docCheck.digits;
  const phoneCheck = validateBrPhone(f.phone || user.phone);
  if (!phoneCheck.ok) return NextResponse.json({ error: "WhatsApp obrigatório (DDD + número) / 必须填写巴西 WhatsApp 手机号", code: "PHONE" }, { status: 400 });
  f.phone = phoneCheck.digits;
  // 邮箱验证：默认不拦截下单、只提醒（结账页有重发按钮）；后台 forceEmailVerification=1 才强制，
  // 且仅 SMTP 已配置时强制（邮件发不出去时不误伤真顾客，靠 CPF+人机验证把关）
  const mailCfg = await mailConfig().catch(() => null);
  const forceEmailVerification = (await getSettings().catch(() => ({} as Record<string, string>))).forceEmailVerification === "1";
  if (forceEmailVerification && mailCfg?.host && !(user as any).emailVerifiedAt)
    return NextResponse.json({ error: "Confirme seu e-mail antes de comprar. Reenviamos o link na sua conta. / 下单前请先验证邮箱（账户页可重发验证邮件）", code: "EMAIL_NOT_VERIFIED" }, { status: 403 });
  // 防刷单占库存：同账户最多 3 笔未付款订单、每小时最多 10 单
  const unpaidCount = await db.order.count({ where: { userId: user.id, status: "created" } });
  if (unpaidCount >= 3) return NextResponse.json({ error: "Você tem 3 pedidos aguardando pagamento. Pague ou cancele antes de novo pedido. / 你已有3笔待付款订单，请先付款或取消再下新单", code: "TOO_MANY_UNPAID" }, { status: 429 });
  const hourCount = await db.order.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600e3) } } });
  if (hourCount >= 10) return NextResponse.json({ error: "Muitos pedidos em pouco tempo, aguarde. / 下单太频繁，请稍后再试", code: "ORDER_RATE" }, { status: 429 });
  // 老账户下单时补齐 CPF/手机绑定
  if (!(user as any).document || !user.phone) {
    const backfillPair = sensitivePair(docCheck.digits, SENSITIVE_CONTEXTS.userDocument);
    await db.user.update({ where: { id: user.id }, data: {
      ...((user as any).document ? {} : { document: backfillPair.cipher, documentBlindIndex: backfillPair.blindIndex }),
      documentType: (user as any).documentType || docCheck.type, phone: user.phone || phoneCheck.digits } }).catch(() => {});
  }
  let q: any;
  try { q = await computeQuote(b); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: e instanceof QuoteError ? 400 : 500 }); }
  // 报价快照校验：带 quoteId 时必须未过期、未使用、且现价与快照一致，否则要求重新确认
  if (b.quoteId) {
    const quote = await db.checkoutQuote.findUnique({ where: { id: String(b.quoteId) } });
    if (!quote || quote.expiresAt < new Date() || quote.usedOrderCode)
      return NextResponse.json({ error: "Cotação expirada, confirme o novo preço / 报价已过期（10分钟），请重新确认价格", code: "QUOTE_EXPIRED",
        newQuote: { subtotal: q.subtotal, freight: q.freight, discount: q.discount, pixDiscount: q.pixDiscount, total: q.total } }, { status: 409 });
    const snap = JSON.parse(quote.snapshotJson);
    const now = quoteSnapshot(q, b);
    if (JSON.stringify(snap) !== JSON.stringify(now))
      return NextResponse.json({ error: "Preço alterado, confirme a nova cotação / 价格已变化，请重新确认新报价", code: "QUOTE_CHANGED",
        newQuote: { subtotal: q.subtotal, freight: q.freight, discount: q.discount, pixDiscount: q.pixDiscount, total: q.total } }, { status: 409 });
  }
  const { orderItems, subtotal, freight, discount, pixDiscount, agentSlug, usedCoupon } = q;
  let total = q.total;
  // 钱包抵扣：按邮箱余额封顶，建单后扣减流水
  let walletUsed = Math.max(0, Math.min(Number(b.walletUsed) || 0, total));
  if (walletUsed > 0) {
    const agg = await db.walletTransaction.aggregate({ where: { email: f.email }, _sum: { amount: true } });
    walletUsed = round2(Math.min(walletUsed, agg._sum.amount || 0));
    total = subMoney(total, walletUsed);
  }
  // 草稿订单优惠：付款链接带来的折扣服务端校验后抵扣；草稿绑定邮箱时必须与下单账户一致
  let draftDiscount = 0, draftCode: string | null = null, draftRow: any = null;
  if (b.draftToken) {
    const draft = await db.draftOrder.findUnique({ where: { token: String(b.draftToken) } });
    if (draft && ["draft", "sent"].includes(draft.status) && (!draft.expiresAt || draft.expiresAt > new Date())) {
      if (draft.customerEmail && draft.customerEmail.toLowerCase() !== f.email)
        return NextResponse.json({ error: "Link de pagamento vinculado a outro e-mail / 该付款链接绑定了其他邮箱，请用绑定邮箱登录下单或联系商家", code: "DRAFT_EMAIL_MISMATCH" }, { status: 403 });
      draftDiscount = round2(Math.min(draft.discount, total));
      total = subMoney(total, draftDiscount); draftCode = draft.code; draftRow = draft;
    }
  }
  let giftCardUsed = 0, giftCardCode: string | null = null;
  if (agentSlug) { const ag = await db.agentProfile.findUnique({ where: { slug: agentSlug } });
    if (agentPenalized(ag)) return NextResponse.json({ error: "Loja suspensa / 该代理店铺已被冻结" }, { status: 403 }); } const agentFreightSubsidy = (q as any).agentFreightSubsidy || 0;
  const code = "PM" + Date.now().toString(36).toUpperCase() + require("crypto").randomBytes(4).toString("hex").toUpperCase();
  // 防超卖：下单先原子预留库存（条件更新 库存>=购买数），抢不到明确售罄；任一失败回滚已预留
  const reserved: any[] = [];
  try {
    for (const oi of orderItems) {
      await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: -oi.qty, reason: "reserve", ref: code });
      reserved.push(oi);
    }
  } catch (e: any) {
    for (const oi of reserved)
      await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: oi.qty, reason: "cancel", ref: code }).catch(() => {});
    const soldOut = /Esgotado|售罄|insuficiente/i.test(e?.message || "");
    return NextResponse.json({ ok: false, soldOut, error: soldOut ? "Esgotado / 已售罄，库存不足（多人同时抢购，手慢无）" : `Erro ao reservar estoque: ${e?.message || e}` }, { status: soldOut ? 409 : 500 });
  }
  // 原子抢占：报价快照 / 优惠券次数 / 草稿状态在建单前条件更新抢占，抢不到整单拒绝（防并发重复核销）；
  // 任一步失败统一回滚库存与已抢占项。
  let couponClaimed = false, draftClaimed = false, quoteClaimed = false;
  const rollbackClaims = async () => {
    for (const oi of reserved)
      await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: oi.qty, reason: "cancel", ref: code }).catch(() => {});
    if (couponClaimed && usedCoupon)
      await db.coupon.updateMany({ where: { id: usedCoupon.id, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } }).catch(() => {});
    if (draftClaimed && draftRow)
      await db.draftOrder.updateMany({ where: { id: draftRow.id, status: "converted", orderCode: code },
        data: { status: draftRow.status, orderCode: null } }).catch(() => {});
    if (quoteClaimed && b.quoteId)
      await db.checkoutQuote.updateMany({ where: { id: String(b.quoteId), usedOrderCode: code }, data: { usedOrderCode: null } }).catch(() => {});
    if (giftCardCode && giftCardUsed > 0) {
      const r = await db.giftCard.updateMany({ where: { code: giftCardCode, status: { in: ["active", "used"] } },
        data: { balance: { increment: giftCardUsed }, status: "active" } }).catch(() => ({ count: 0 }));
      if (!r.count) await db.giftCard.updateMany({ where: { code: giftCardCode }, data: { balance: { increment: giftCardUsed } } }).catch(() => {});
      const gc = await db.giftCard.findUnique({ where: { code: giftCardCode } }).catch(() => null);
      if (gc) await db.giftCardTx.create({ data: { giftCardId: gc.id, amount: giftCardUsed, type: "refund", ref: code } }).catch(() => {});
    }
  };
  if (b.quoteId) {
    const r = await db.checkoutQuote.updateMany({ where: { id: String(b.quoteId), usedOrderCode: null, expiresAt: { gt: new Date() } },
      data: { usedOrderCode: code } });
    if (!r.count) { await rollbackClaims();
      return NextResponse.json({ error: "Cotação já utilizada ou expirada / 报价已被使用或已过期，请重新确认价格", code: "QUOTE_USED" }, { status: 409 }); }
    quoteClaimed = true;
  }
  if (usedCoupon) {
    const freshCoupon = await db.coupon.findUnique({ where: { id: usedCoupon.id } });
    const r = freshCoupon ? await db.coupon.updateMany({
      where: { id: freshCoupon.id, active: true, status: "approved",
        ...(freshCoupon.usageLimit ? { usedCount: { lt: freshCoupon.usageLimit } } : {}) },
      data: { usedCount: { increment: 1 } } }) : { count: 0 };
    if (!r.count) { await rollbackClaims();
      return NextResponse.json({ error: "Cupom esgotado ou inválido / 优惠券已被抢完或失效，请去掉优惠券重新下单", code: "COUPON_EXHAUSTED" }, { status: 409 }); }
    couponClaimed = true;
  }
  if (draftRow) {
    const r = await db.draftOrder.updateMany({
      where: { id: draftRow.id, status: { in: ["draft", "sent"] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      data: { status: "converted", orderCode: code } });
    if (!r.count) { await rollbackClaims();
      return NextResponse.json({ error: "Link de pagamento já utilizado / 该付款链接已被使用，请勿重复下单", code: "DRAFT_USED" }, { status: 409 }); }
    draftClaimed = true;
  }
  // 礼品卡抵扣：原子扣减余额，失败整单拒绝（不先建单后扣卡）；流水 ref 直接记订单号防串单
  if (b.giftCardCode && total > 0) {
    const r = await redeemGiftCard(String(b.giftCardCode), total, code);
    if (!r.ok) { await rollbackClaims(); return NextResponse.json({ error: r.error }, { status: 400 }); }
    giftCardUsed = r.used; giftCardCode = r.code || null;
    total = subMoney(total, giftCardUsed);
  }
  const timeoutMin = b.method === "boleto" ? 3 * 24 * 60 : await paymentTimeoutMinutes(); // boleto 1-3天到账，预留单独3天
  let order: any;
  try {
    // 建单与钱包扣减同事务：事务内重算余额（SQLite 单连接串行化），并发下单不超额扣钱包；
    // 余额不足整单拒绝并回滚库存/券/草稿/礼品卡。
    order = await db.$transaction(async (tx) => {
      if (walletUsed > 0) {
        const agg = await tx.walletTransaction.aggregate({ where: { email: f.email }, _sum: { amount: true } });
        if ((agg._sum.amount || 0) < walletUsed - 0.001) throw new Error("WALLET_INSUFFICIENT");
      }
      const orderDocPair = sensitivePair(b.form.document, SENSITIVE_CONTEXTS.orderDocument);
      const created = await tx.order.create({
        data: {
          code, userId: user?.id || null, agentSlug,
          customerName: b.form.name, customerEmail: b.form.email, customerPhone: b.form.phone || null,
          document: orderDocPair.cipher, documentBlindIndex: orderDocPair.blindIndex,
          addressJson: JSON.stringify({ cep: b.form.cep, street: b.form.street, number: b.form.number, complement: b.form.complement, district: b.form.district, city: b.form.city, uf: b.form.uf }),
          subtotal, freight, discount: discount + pixDiscount, total, walletUsed, giftCardCode, giftCardUsed, draftCode,
          paymentMethod: b.method, installments: b.installments || 1, couponCode: usedCoupon ? usedCoupon.code : null, channel: b.channel || null, clientRequestId, requestHash: hash, quoteId: b.quoteId || null,
          stockReserved: true, reservedUntil: new Date(Date.now() + timeoutMin * 60000),
          items: { create: orderItems },
        },
      });
      if (walletUsed > 0)
        await tx.walletTransaction.create({ data: { email: f.email, amount: -walletUsed, type: "checkout_deduct", ref: code,
          idempotencyKey: `checkout_deduct:${code}:${f.email}:0` } });
      return created;
    });
  } catch (e: any) { // 建单失败回滚库存/券/草稿/报价/礼品卡
    await rollbackClaims();
    if (e?.message === "WALLET_INSUFFICIENT")
      return NextResponse.json({ error: "Saldo da carteira insuficiente / 钱包余额不足（可能刚被其他订单使用），请刷新后重新下单", code: "WALLET_INSUFFICIENT" }, { status: 400 });
    // 幂等并发撞键则返回先建好的原订单
    if (clientRequestId && /Unique constraint|clientRequestId/i.test(e?.message || "")) {
      const existed = await db.order.findUnique({ where: { clientRequestId } });
      if (existed && existed.requestHash === hash)
        return NextResponse.json({ ok: true, code: existed.code, total: existed.total, idempotent: true, payment: { id: existed.paymentId || "", status: existed.paymentStatus } });
      return NextResponse.json({ error: "Requisição repetida / 重复请求参数冲突", code: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
    }
    return NextResponse.json({ error: e.message || "Erro" }, { status: 500 });
  }
  for (const oi of orderItems)
    await db.product.update({ where: { id: oi.productId }, data: { salesCount: { increment: oi.qty } } });
  // 风控先于佣金：自购判定后佣金直接冻结（不进可提现），商家在风控页处理
  const risk = await assessOrderRisk(order, req, b).catch(() => ({ flags: [] as string[], score: 0 }));
  // 代理佣金（待结算，签收+等待期后转可提现）：按实收计——总折扣（券/活动/Pix/草稿）
  // 按商品小计比例分摊到每行；混店多代理逐行归因，只给与该行 listing 匹配的代理。
  {
    const itemAgents: (string | null)[] = (q as any).itemAgents || orderItems.map(() => agentSlug);
    const totalDiscount = discount + pixDiscount + draftDiscount;
    const netRatio = subtotal > 0 ? Math.max(0, 1 - totalDiscount / subtotal) : 1;
    const byAgent = new Map<string, { gross: number; lines: { oi: any; net: number }[] }>();
    orderItems.forEach((oi: any, i: number) => {
      const slug = itemAgents[i];
      if (!slug) return;
      const g = byAgent.get(slug) || { gross: 0, lines: [] };
      g.gross += oi.unitPrice * oi.qty;
      g.lines.push({ oi, net: oi.unitPrice * oi.qty * netRatio });
      byAgent.set(slug, g);
    });
    const planCfg = await planSettings();
    let subsidyLeft = agentFreightSubsidy;
    for (const [slug, g] of byAgent) {
      const agent = await db.agentProfile.findUnique({ where: { slug }, include: { user: true } });
      if (!agent) continue;
      const planBonus = planCfg.enabled && hasPaidBenefits(agent, planCfg) ? planCfg.commissionBonus : 0; // 付费版高佣金档
      let commission = 0;
      for (const { oi, net } of g.lines) {
        const prod = await db.product.findUnique({ where: { id: oi.productId } });
        const rate = Math.max(agent.commissionRate, prod?.commissionRate || 0) + planBonus;
        commission += net * rate;
      }
      const subsidy = Math.min(subsidyLeft, commission); subsidyLeft -= subsidy;
      commission = Math.max(0, commission - subsidy); // 代理补贴运费从佣金扣
      const selfPurchase = f.email === agent.user.email.toLowerCase()
        || (!!docCheck.digits && docCheck.digits === plainSensitive(agent.document, SENSITIVE_CONTEXTS.agentDocument))
        || (slug === agentSlug && risk.flags.includes("self_purchase"));
      await db.commission.create({ data: { agentId: agent.id, orderId: order.id,
        amount: round2(commission), idempotencyKey: `sale:${order.id}:${agent.id}`,
        status: selfPurchase ? "frozen" : "pending", frozenFrom: selfPurchase ? "pending" : null,
        type: "sale",
        note: [selfPurchase ? "self_purchase 自购佣金冻结" : "",
          subsidy ? `Frete subsidiado pelo revendedor: -R$ ${subsidy.toFixed(2)}` : ""].filter(Boolean).join(" · ") || undefined } });
      // 团队佣金：上级代理按等级 teamRate 分成（基数同为该代理实收小计）
      if (agent.invitedById) {
        const parent = await db.agentProfile.findUnique({ where: { id: agent.invitedById } });
        if (parent && parent.status === "approved" && parent.identityStatus === "approved") {
          const cfg = await db.agentLevelConfig.findUnique({ where: { level: parent.level } });
          const teamAmount = mulRate(g.gross * netRatio, cfg?.teamRate ?? 0.03);
          if (teamAmount > 0) await db.commission.create({ data: { agentId: parent.id, orderId: order.id,
            amount: teamAmount, idempotencyKey: `team:${order.id}:${parent.id}`,
            status: selfPurchase ? "frozen" : "pending",
            frozenFrom: selfPurchase ? "pending" : null, type: "team",
            note: `Equipe: ${agent.storeName}${selfPurchase ? " · self_purchase 自购冻结" : ""}` } });
        }
      }
      // CRM 自动沉淀客户
      if (b.form.email) await db.agentCustomer.upsert({
        where: { agentId_email: { agentId: agent.id, email: String(b.form.email).toLowerCase() } },
        update: { name: b.form.name, phone: b.form.phone || undefined, orderCount: { increment: 1 }, totalSpent: { increment: total }, lastOrderAt: new Date() },
        create: { agentId: agent.id, name: b.form.name, email: String(b.form.email).toLowerCase(), phone: b.form.phone || null, orderCount: 1, totalSpent: total, lastOrderAt: new Date() } }).catch(() => {});
    }
  }
  if (b.abandonedToken) await db.abandonedCart.updateMany({ where: { token: String(b.abandonedToken) },
    data: { status: "recovered", recoveredOrderCode: code } }).catch(() => {});
  else if (f.email) await db.abandonedCart.updateMany({ where: { email: f.email, status: { in: ["open", "reminded"] } },
    data: { status: "recovered", recoveredOrderCode: code } }).catch(() => {});
  // 钱包扣减已与建单同事务完成；券/草稿/报价已在建单前原子抢占核销
  const payment = total <= 0 ? { demo: false, id: `${giftCardUsed > 0 ? "GIFTCARD" : "WALLET"}-${code}`, status: "approved" }
    : await createPayment({ code, total, method: b.method, installments: b.installments || 1, email: b.form.email, name: b.form.name, document: b.form.document,
        cardToken: b.cardToken, paymentMethodId: b.paymentMethodId, issuerId: b.issuerId });
  if (payment.id) await db.order.update({ where: { id: order.id }, data: { paymentId: payment.id,
    paymentStatus: payment.status === "approved" ? "paid" : "pending",
    status: payment.status === "approved" ? "paid" : "created",
    // 支付确认：预留转正式扣减；未付保留预留，超时自动释放
    ...(payment.status === "approved" ? { stockReserved: false, reservedUntil: null } : {}) } });
  notifyCustomer(order, "tplOrderCreated").catch(() => {});
  return NextResponse.json({ ok: true, code, total, walletUsed, giftCardUsed, riskFlags: risk.flags, payment, reservedUntil: order.reservedUntil, paymentTimeoutMinutes: timeoutMin });
}

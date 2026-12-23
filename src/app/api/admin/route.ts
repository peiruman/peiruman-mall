import crypto from "crypto";
import { NextResponse } from "next/server";
import { db, getSettings, saveSetting } from "@/lib/db";
import { getCurrentUser, hashPassword } from "@/lib/auth";
import { validatePassword } from "@/lib/password";
import { hasPermission, logOp, PERMISSIONS, ACTION_PERMISSIONS, actionPermLabel } from "@/lib/pricing";
import { specCombos, optionsKey, variantName, skuFromOptions, adjustStock, notifyAgentBySlug } from "@/lib/inventory";
import { resolveTrackingUrl, syncTracking, addDemoTracking, correiosConfigured, ALL_CARRIER_KEYS } from "@/lib/logistics";
import { unfreezeOrderFunds, deductCommissionOnRefund } from "@/lib/funds";
import { reasonLabel, typeLabel, refundDestinationLabel } from "@/lib/returns";
import { refundPayment } from "@/lib/payment";
import { penalizeAgent } from "@/lib/risk";
import { adjustStock as adjStock2 } from "@/lib/inventory";
import { releaseReservation, restoreOrderWalletGift } from "@/lib/reservations";
import { softDeleteOrder, restoreDeletedOrder } from "@/lib/orderDelete";
import { guardCompliance, checkCompliance } from "@/lib/compliance";
import { notifyCustomer, notifyPerson } from "@/lib/notify";
import { sendMail, mailTemplate, mailConfig, mailDiagnostics, explainMailError, sendVerificationEmail, sendPasswordResetEmail, mailFailureMessage, createAuthToken, siteBase } from "@/lib/mail";
import { scheduleCommissionAvailability, promoteMatureCommissions } from "@/lib/rules";
import { festivalByKey, festivalPeriod } from "@/lib/festivals";
import { issueInvoice, maybeAutoIssue, cancelOneInvoice, cancelInvoicesForRefund } from "@/lib/invoice";
import { pipelineGuard } from "@/lib/pipeline";
import { normalizeTheme } from "@/lib/theme";
import { remindAbandonedCart, createDraftOrder, sendDraftOrder, issueGiftCard, runAutomations, ensureAutomationRules } from "@/lib/growth";
import { validateDocument } from "@/lib/identity";
import { validateBrPhone, isDisposableEmail } from "@/lib/captcha";
import { validSubdomain, mainDomain } from "@/lib/subdomain";
import { normalizePixDiscountPercent, formatPixDiscountPercent } from "@/lib/pixDiscount";
import { parseHomeSectionOrder, parseHomePosterOrder, parseHomePosterHidden, parseHomeModuleConfig, serializeHomeModuleConfig } from "@/lib/homeSections";
import { parseParceirosConfig } from "@/lib/parceiros";
import { parseActivityConfig } from "@/lib/activity";
import { validatePromotion } from "@/lib/promotionValidate";
import { round2, subMoney, sumMoney, mulRate } from "@/lib/money";
import { sensitivePair, sensitiveWhere, plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";

// 发货流水线：是否跳过开票（订单页开关 settings.shipSkipInvoice=1）
async function shipSkipInvoice() { const s = await getSettings().catch(() => ({} as Record<string, string>)); return s.shipSkipInvoice === "1"; }
async function orderWithInvoices(id: string) {
  return db.order.findUnique({ where: { id }, include: { invoices: { select: { status: true } } } });
}

// 提现审核（单笔/批量共用同一状态流转规则）：返回 {ok, amount} 或 {ok:false, error}
async function reviewAgentWithdrawal(user: any, id: string, status: string) {
  const cur = await db.withdrawal.findUnique({ where: { id } });
  if (!cur) return { ok: false, error: "Saque não encontrado / 提现单不存在" };
  const allowed: Record<string, string[]> = { pending: ["approved", "rejected"], approved: ["paid", "rejected"], paid: [], rejected: [] };
  if (!(allowed[cur.status] || []).includes(status)) return { ok: false, error: `Transição inválida ${cur.status}→${status} / 提现状态不能这样流转` };
  // 状态抢占与 paid 佣金核销同事务：并发审核只有一笔成功，核销不重复、不超额
  const w = await db.$transaction(async (tx) => {
    const claimed = await tx.withdrawal.updateMany({ where: { id, status: cur.status }, data: { status } });
    if (!claimed.count) return null;
    if (status === "paid") {
      let remaining = round2(cur.amount);
      const comms = await tx.commission.findMany({ where: { agentId: cur.agentId, status: "available", amount: { gt: 0 } }, orderBy: { createdAt: "asc" } }); // 负余额追偿行不核销
      for (const c of comms) {
        if (remaining <= 0) break;
        if (c.amount <= remaining + 0.001) {
          const r = await tx.commission.updateMany({ where: { id: c.id, status: "available" }, data: { status: "withdrawn" } });
          if (r.count) remaining = subMoney(remaining, c.amount);
        } else {
          // 部分核销：原佣金保留剩余 available，拆出已提现部分（不整笔吞掉差额）
          const r = await tx.commission.updateMany({ where: { id: c.id, status: "available", amount: c.amount },
            data: { amount: subMoney(c.amount, remaining) } });
          if (r.count) {
            await tx.commission.create({ data: { agentId: c.agentId, orderId: c.orderId, amount: remaining,
              type: c.type, status: "withdrawn", idempotencyKey: `withdrawal_split:${cur.id}:${c.id}`,
              note: `提现核销拆分 ${cur.id}` } });
            remaining = 0;
          }
        }
      }
      if (remaining > 0.01) throw new Error("COMMISSION_INSUFFICIENT");
    }
    return tx.withdrawal.findUnique({ where: { id } });
  }).catch((e: any) => e?.message === "COMMISSION_INSUFFICIENT" ? "INSUFFICIENT" as const : (() => { throw e; })());
  if (w === "INSUFFICIENT") return { ok: false, error: "Comissão disponível insuficiente para baixar / 可提现佣金不足以核销该提现单（可能已被退款扣佣），请核对后再标记已打款" };
  if (!w) return { ok: false, error: "Status já alterado / 提现状态已被更改（可能已处理），请刷新" };
  await logOp(user, "admin.withdrawal.review", `${w.id} ${cur.status}->${status} R$${w.amount}`);
  if (status === "paid" || status === "rejected") {
    const ag = await db.agentProfile.findUnique({ where: { id: w.agentId }, include: { user: true } }).catch(() => null);
    if (ag?.user) notifyPerson({ userId: ag.user.id, email: ag.user.email, phone: ag.user.phone },
      status === "paid" ? "tplWithdrawalPaid" : "tplWithdrawalRejected",
      { total: `R$ ${w.amount.toFixed(2)}` }, "/agent").catch(() => {});
  }
  return { ok: true, amount: w.amount };
}
async function reviewCustomerWithdrawal(user: any, id: string, status: string, reason?: string) {
  const cur = await db.customerWithdrawal.findUnique({ where: { id } });
  if (!cur) return { ok: false, error: "Saque não encontrado / 买家提现单不存在" };
  const allowed: Record<string, string[]> = { pending: ["approved", "rejected"], approved: ["paid", "rejected"], paid: [], rejected: [], cancelled: [] };
  if (!(allowed[cur.status] || []).includes(status)) return { ok: false, error: `Transição inválida ${cur.status}→${status} / 提现状态不能这样流转` };
  if (status === "rejected" && !String(reason || "").trim())
    return { ok: false, error: "Informe o motivo da rejeição / 驳回提现必须填写原因" };
  let changed = 0;
  await db.$transaction(async (tx) => {
    const r = await tx.customerWithdrawal.updateMany({ where: { id: cur.id, status: cur.status },
      data: { status, rejectReason: status === "rejected" ? String(reason).trim() : null,
        reviewedAt: new Date(), paidAt: status === "paid" ? new Date() : cur.paidAt } });
    changed = r.count;
    // 驳回退回冻结余额；批准/已打款不重复扣（申请时已冻结扣减）
    if (r.count && status === "rejected")
      await tx.walletTransaction.create({ data: { email: cur.email, amount: round2(cur.amount), type: "withdrawal_refund", ref: cur.id,
        idempotencyKey: `withdrawal_refund:${cur.id}` } });
  });
  if (!changed) return { ok: false, error: "Status já alterado / 状态已被更改，请刷新" };
  await logOp(user, "admin.customerWithdrawal.review", `${cur.id} ${cur.status}->${status} R$${cur.amount} ${cur.email}`);
  if (status === "paid" || status === "rejected")
    notifyPerson({ userId: cur.userId, email: cur.email }, status === "paid" ? "tplWithdrawalPaid" : "tplWithdrawalRejected",
      { total: `R$ ${cur.amount.toFixed(2)}` }, "/conta?tab=carteira").catch(() => {});
  return { ok: true, amount: cur.amount };
}
// 批量提现审核：逐笔走单笔规则，不符合状态的跳过并汇报，不整批失败
async function bulkReviewWithdrawals(user: any, kind: "agent" | "customer", ids: any, status: string, reason?: string) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))].slice(0, 500);
  if (!list.length) return NextResponse.json({ error: "Nenhum saque selecionado / 未勾选提现单" }, { status: 400 });
  if (!["approved", "paid", "rejected"].includes(status)) return NextResponse.json({ error: "Status inválido / 状态无效" }, { status: 400 });
  if (kind === "customer" && status === "rejected" && !String(reason || "").trim())
    return NextResponse.json({ error: "Informe o motivo da rejeição / 驳回提现必须填写原因" }, { status: 400 });
  let done = 0, totalAmount = 0; const skipped: { id: string; error: string }[] = [];
  for (const id of list) {
    const r = kind === "agent" ? await reviewAgentWithdrawal(user, id, status) : await reviewCustomerWithdrawal(user, id, status, reason);
    if (r.ok) { done++; totalAmount += (r as any).amount || 0; } else skipped.push({ id, error: (r as any).error || "erro" });
  }
  await logOp(user, `admin.${kind === "agent" ? "withdrawal" : "customerWithdrawal"}.bulkReview`, `${status} done=${done} skipped=${skipped.length} R$${totalAmount.toFixed(2)}`);
  return NextResponse.json({ ok: true, done, skipped, totalAmount });
}


// 客户邮箱管理：仅超管/客服（support 角色或被单独授予 support 权限），运营等其他角色不可改
function canManageCustomerEmail(user: any) {
  if (!user || user.role !== "admin") return false;
  if (!user.adminRole || user.adminRole === "super" || user.adminRole === "support") return true;
  try { return JSON.parse(user.permissionsJson || "[]").includes("support"); } catch { return false; }
}
async function sendCustomerLink(user: any, target: any, kind: "verify" | "reset") {
  const purpose = kind === "verify" ? "verify_email" : "reset_password";
  const last = await db.emailOutbox.findFirst({ where: { toEmail: target.email.toLowerCase(), purpose }, orderBy: { createdAt: "desc" } });
  const wait = last ? 60 - Math.floor((Date.now() - last.createdAt.getTime()) / 1000) : 0;
  if (wait > 0) return { ok: false, status: 429, error: `Aguarde ${wait}s / 请等 ${wait} 秒再发送（先让客户看垃圾邮件箱）` };
  const r: any = kind === "verify" ? await sendVerificationEmail(target.id, target.email) : await sendPasswordResetEmail(target.id, target.email);
  await logOp(user, `admin.customer.send${kind === "verify" ? "Verify" : "Reset"}`, `${target.id} ${target.email} ok=${r.ok} demo=${!!r.demo} ${r.error || ""}`.slice(0, 300));
  if (!r.ok || r.demo) return { ok: false, status: 502, demo: !!r.demo, error: mailFailureMessage(r) };
  return { ok: true, message: kind === "verify" ? `✓ 验证链接已发到 ${target.email}` : `✓ 重置密码链接已发到 ${target.email}（2小时有效）` };
}

// 员工激活链接（R-A06）：一次性、48 小时有效，复用 AuthToken（只存哈希、发新废旧、原子消费）。
// 链接只在本次响应里返回给超级管理员当场转交员工，绝不落日志/发件箱/通知。
const STAFF_ACTIVATION_HOURS = 48;
async function issueStaffActivation(actor: any, target: { id: string; email: string }, forcedReset = false) {
  const raw = await createAuthToken(target.id, target.email, "staff_activation", STAFF_ACTIVATION_HOURS);
  const activationLink = `${await siteBase()}/conta/recuperar?token=${raw}`;
  await logOp(actor, "admin.adminUser.activationLink",
    `${target.email} forcedReset=${forcedReset} expires=${STAFF_ACTIVATION_HOURS}h`); // 只记邮箱与有效期，不记链接
  return { activationLink, activationExpiresAt: new Date(Date.now() + STAFF_ACTIVATION_HOURS * 3600e3).toISOString() };
}
// 随机不可用密码：激活前账号无法用任何已知密码登录（管理员也不知道）
const unusablePasswordHash = () => hashPassword(crypto.randomBytes(32).toString("hex"));

// 商家后台通用接口：action 分发，全部要求 admin 登录
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  const permOf = (a: string) => a.startsWith("product") || a.startsWith("category") || a.startsWith("attrTemplate") || a.startsWith("compliance") || a.startsWith("variant") || a.startsWith("stock") ? "products"
    : a.startsWith("order") || a.startsWith("return") ? "orders" : a.startsWith("agentMaterial") ? "marketing" : a.startsWith("agent") ? "agents"
    : a.startsWith("pricing") || a.startsWith("level") ? "pricing"
    : a.startsWith("coupon") || a.startsWith("promotion") || a.startsWith("material") || a.startsWith("festival") ? "marketing"
    : a.startsWith("withdrawal") || a.startsWith("customerWithdrawal") || a.startsWith("settlement") ? "finance"
    : a.startsWith("risk") || a.startsWith("demo") ? "system" : a.startsWith("infra") ? "settings" : a.startsWith("bannedWord") || a.startsWith("dataRequest") ? "settings" : a.startsWith("realLife") ? "homepage" : a.startsWith("section") ? "homepage" : a.startsWith("settings") || a.startsWith("mail.") || a.startsWith("payment") || a.startsWith("logistics") ? "settings"
    : a.startsWith("review") ? "support" : a.startsWith("abandoned") || a.startsWith("segment") ? "marketing" : a.startsWith("customerTag") || a.startsWith("customer.") ? "support" : a.startsWith("draft") ? "orders" : a.startsWith("giftCard") ? "finance" : a.startsWith("automation") ? "system" : a.startsWith("adminUser") || a.startsWith("secrets") ? "system" : a.startsWith("invoice") || a.startsWith("nfe") ? "finance" : "";
  const need = permOf(b.action || "");
  if (need && !hasPermission(user, need))
    return NextResponse.json({ error: "Sem permissão para esta função / 无此功能权限" }, { status: 403 });
  // 动作级权限（R-A07）：批量/资金动作在模块权限之外再校验，拒绝也记审计日志
  const requireAction = async (perm: string) => {
    if (hasPermission(user, perm)) return null;
    await logOp(user, "admin.permission.denied", `${b.action} need=${perm}`);
    return NextResponse.json({ error: `Sem permissão para esta ação / 无「${actionPermLabel(perm)}」动作权限，请超级管理员在员工子账号里单独授权`, code: "ACTION_PERMISSION_DENIED", perm }, { status: 403 });
  };
  try {
    switch (b.action) {
      case "product.save": {
        const d = b.data;
        const guard = await guardCompliance({ texts: [d.namePt, d.nameZh, d.descPt, d.descZh], scene: "product", actorRole: "admin", actorName: user.email });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        // 未传的价格字段保留原值（传空字符串才是清空），防旧表单保存把等级价/限价/划线价抹掉
        const prevSave = d.id ? await db.product.findUnique({ where: { id: d.id },
          select: { compareAtPrice: true, agentPriceSilver: true, agentPriceGold: true, minSellPrice: true } }) : null;
        const keepNum = (v: any, prev: any) => v === undefined ? (prev ?? null) : v === "" || v === null ? null : parseFloat(v);
        const data = { slug: d.slug, namePt: d.namePt, nameZh: d.nameZh, descPt: d.descPt || "", descZh: d.descZh || "",
          costPrice: parseFloat(d.costPrice) || 0, price: parseFloat(d.price),
          compareAtPrice: d.compareAtPrice === undefined ? (prevSave?.compareAtPrice ?? null)
            : parseFloat(d.compareAtPrice) > parseFloat(d.price) ? parseFloat(d.compareAtPrice) : null,
          agentPrice: parseFloat(d.agentPrice),
          agentPriceSilver: keepNum(d.agentPriceSilver, prevSave?.agentPriceSilver),
          agentPriceGold: keepNum(d.agentPriceGold, prevSave?.agentPriceGold),
          minSellPrice: keepNum(d.minSellPrice, prevSave?.minSellPrice), commissionRate: parseFloat(d.commissionRate || 0.1),
          stock: parseInt(d.stock || 0), imageUrl: d.imageUrl || "/images/placeholder.svg",
          imagesJson: JSON.stringify((Array.isArray(d.images) ? d.images : String(d.images || "").split(/\n|,/)).map((x: string) => x.trim()).filter(Boolean).slice(0, 9)),
          videoUrl: d.videoUrl || null,
          colorsJson: JSON.stringify(d.colors || []), sizesJson: JSON.stringify(d.sizes || []),
          categoryId: d.categoryId, active: !!d.active, featured: !!d.featured, ncm: d.ncm || null, noRestock: !!d.noRestock };
        const beforeP = d.id ? await db.product.findUnique({ where: { id: d.id },
          select: { price: true, agentPrice: true, commissionRate: true, costPrice: true } }) : null;
        const p = d.id ? await db.product.update({ where: { id: d.id }, data }) : await db.product.create({ data });
        await logOp(user, "admin.product.save",
          `${p.slug} price ${beforeP?.price ?? "-"}->${p.price} agentPrice ${beforeP?.agentPrice ?? "-"}->${p.agentPrice} cost ${beforeP?.costPrice ?? "-"}->${p.costPrice} commission ${beforeP?.commissionRate ?? "-"}->${p.commissionRate}`);
        return NextResponse.json({ ok: true, product: p });
      }

      case "compliance.check": { // 发布页名称/描述违规词实时检测
        const hits = await checkCompliance([b.text]);
        return NextResponse.json({ ok: true, hits });
      }
      case "attrTemplate.save": { // 属性模板维护（按类目 slug）
        const d = b.data;
        if (!d.categorySlug || !Array.isArray(d.fields)) return NextResponse.json({ error: "模板数据不完整" }, { status: 400 });
        const t = await db.attributeTemplate.upsert({ where: { categorySlug: d.categorySlug },
          update: { namePt: d.namePt || d.categorySlug, nameZh: d.nameZh || d.categorySlug, fieldsJson: JSON.stringify(d.fields) },
          create: { categorySlug: d.categorySlug, namePt: d.namePt || d.categorySlug, nameZh: d.nameZh || d.categorySlug, fieldsJson: JSON.stringify(d.fields) } });
        await logOp(user, "admin.attrTemplate.save", d.categorySlug);
        return NextResponse.json({ ok: true, template: t });
      }
      case "product.publish": { // Shopee 式新品发布：基本信息+属性+图文+SKU表+物流，草稿/上架
        const d = b.data; const publish = !!d.publish;
        const namePt = String(d.namePt || "").slice(0, 120), nameZh = String(d.nameZh || "").slice(0, 120);
        const images = (Array.isArray(d.images) ? d.images : []).filter(Boolean).slice(0, 9);
        const images34 = (Array.isArray(d.images34) ? d.images34 : []).filter(Boolean).slice(0, 9);
        if (publish) {
          if (!images.length) return NextResponse.json({ error: "Adicione ao menos 1 imagem 1:1 / 请至少上传1张1:1图片" }, { status: 400 });
          if (!namePt && !nameZh) return NextResponse.json({ error: "Preencha o nome do produto / 请填写商品名称" }, { status: 400 });
          if (!d.categoryId) return NextResponse.json({ error: "Selecione a categoria / 请选择类别" }, { status: 400 });
          if (!(parseFloat(d.price) > 0)) return NextResponse.json({ error: "Preencha o preço de venda / 请填写零售价" }, { status: 400 });
          const attrs = d.attributes || {};
          if (d.brandRequired && !attrs.brand) return NextResponse.json({ error: "Selecione a marca (obrigatório) / 品牌为必填" }, { status: 400 });
          const guard = await guardCompliance({ texts: [namePt, nameZh, d.descPt, d.descZh], scene: "product-publish", actorRole: "admin", actorName: user.email });
          if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        }
        const slugBase = String(d.slug || namePt || nameZh || "produto").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "produto";
        let slug = slugBase;
        if (!d.id) { let i = 2; while (await db.product.findUnique({ where: { slug } })) slug = `${slugBase}-${i++}`; }
        // 只有第一个规格维度（如颜色）保留实物图，规格2及以后只文字
        const dims = (Array.isArray(d.dims) ? d.dims.filter((x: any) => x.namePt && x.values?.length).slice(0, 3) : [])
          .map((x: any, di: number) => ({ namePt: String(x.namePt).slice(0, 40), nameZh: String(x.nameZh || x.namePt).slice(0, 40),
            values: x.values.slice(0, 60).map((v: any) => ({ pt: String(v.pt || "").slice(0, 60), zh: String(v.zh || v.pt || "").slice(0, 60),
              ...(di === 0 && typeof v.image === "string" && /^(\/|https?:\/\/)/.test(v.image) && v.image.length < 500 ? { image: v.image } : {}) })).filter((v: any) => v.pt) }));
        const rows = Array.isArray(d.variantRows) ? d.variantRows : [];
        const totalStock = rows.length ? rows.reduce((a: number, r: any) => a + (parseInt(r.stock) || 0), 0) : parseInt(d.stock || 0);
        const prevPub = d.id ? await db.product.findUnique({ where: { id: d.id },
          select: { compareAtPrice: true, agentPriceSilver: true, agentPriceGold: true, minSellPrice: true } }) : null;
        const keepPub = (v: any, prev: any) => v === undefined ? (prev ?? null) : v === "" || v === null ? null : parseFloat(v);
        const data: any = {
          slug, namePt: namePt || nameZh, nameZh: nameZh || namePt, descPt: d.descPt || "", descZh: d.descZh || "",
          costPrice: parseFloat(d.costPrice) || 0, price: parseFloat(d.price) || 0,
          compareAtPrice: d.compareAtPrice === undefined ? (prevPub?.compareAtPrice ?? null)
            : parseFloat(d.compareAtPrice) > parseFloat(d.price) ? parseFloat(d.compareAtPrice) : null,
          agentPrice: parseFloat(d.agentPrice) || parseFloat(d.price) || 0,
          agentPriceSilver: keepPub(d.agentPriceSilver, prevPub?.agentPriceSilver),
          agentPriceGold: keepPub(d.agentPriceGold, prevPub?.agentPriceGold),
          minSellPrice: keepPub(d.minSellPrice, prevPub?.minSellPrice),
          commissionRate: parseFloat(d.commissionRate ?? 0.12),
          stock: totalStock, imageUrl: images[0] || "/images/placeholder.svg",
          imagesJson: JSON.stringify(images), images34Json: JSON.stringify(images34),
          videoUrl: d.videoUrl || null, categoryId: d.categoryId,
          status: publish ? "active" : "draft", active: publish,
          brand: String((d.attributes || {}).brand || d.brand || ""),
          attributesJson: JSON.stringify(d.attributes || {}),
          detailBlocksJson: JSON.stringify(Array.isArray(d.detailBlocks) ? d.detailBlocks.slice(0, 40) : []),
          specDimsJson: JSON.stringify(dims),
          colorsJson: JSON.stringify(dims[0]?.values?.map((v: any) => v.pt) || []),
          weightGrams: parseInt(d.weightGrams || 0), lengthCm: parseFloat(d.lengthCm || 0),
          widthCm: parseFloat(d.widthCm || 0), heightCm: parseFloat(d.heightCm || 0),
          freightTemplate: d.freightTemplate || "correios-pac",
          ncm: d.ncm || null, featured: !!d.featured, noRestock: !!d.noRestock,
        };
        const p = d.id ? await db.product.update({ where: { id: d.id }, data }) : await db.product.create({ data });
        // SKU 表落库：按组合键 upsert，消失的组合停用，库存变动记流水
        if (rows.length) {
          const keys: string[] = [];
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            // SKU 组合里也只有第一个规格选项可带实物图
            const opts = (r.options || []).map((o: any, oi: number) => { if (oi === 0) return o; const { image, ...rest } = o; return rest; });
            const key = optionsKey(opts); keys.push(key);
            const exists = await db.productVariant.findUnique({ where: { productId_optionsKey: { productId: p.id, optionsKey: key } } });
            let sku = String(r.skuCode || "").trim().toUpperCase() || skuFromOptions(d.skuPrefix || slug, opts, i);
            const skuTaken = await db.productVariant.findUnique({ where: { skuCode: sku } });
            if (skuTaken && skuTaken.id !== exists?.id) sku = `${sku}-${i + 1}`.slice(0, 40);
            const vData = { skuCode: sku, optionsJson: JSON.stringify(opts), namePt: variantName(opts, false), nameZh: variantName(opts, true),
              costPrice: parseFloat(r.costPrice) || data.costPrice || 0, price: parseFloat(r.price) || data.price, agentPrice: parseFloat(r.agentPrice) || data.agentPrice,
              stock: parseInt(r.stock || 0), barcode: r.barcode || null, imageUrl: r.imageUrl || opts.find((o: any) => o.image)?.image || data.imageUrl,
              weightGrams: data.weightGrams || null, active: true, sort: i };
            const v = exists ? await db.productVariant.update({ where: { id: exists.id }, data: vData })
              : await db.productVariant.create({ data: { productId: p.id, optionsKey: key, ...vData } });
            const delta = v.stock - (exists?.stock || 0);
            if (delta) await db.stockMovement.create({ data: { productId: p.id, variantId: v.id, delta, balanceAfter: v.stock, reason: exists ? "manual" : "init", ref: "product.publish" } });
          }
          await db.productVariant.updateMany({ where: { productId: p.id, optionsKey: { notIn: keys } }, data: { active: false } });
        }
        await logOp(user, publish ? "admin.product.publish" : "admin.product.draft", `${p.slug} variants=${rows.length} price=${p.price} agentPrice=${p.agentPrice} commission=${p.commissionRate}`);
        return NextResponse.json({ ok: true, product: p });
      }
      case "product.delete": { // 有订单的商品只下架不删；无订单级联删 SKU/流水/铺货
        const orders = await db.orderItem.count({ where: { productId: b.id } });
        if (orders) { const dp = await db.product.update({ where: { id: b.id }, data: { active: false, status: "inactive" } });
          await logOp(user, "admin.product.delete.deactivate", `${dp.slug} orders=${orders}`);
          return NextResponse.json({ ok: true, deactivated: true, message: "商品已有订单，已下架未删除" }); }
        await db.$transaction([
          db.stockMovement.deleteMany({ where: { productId: b.id } }),
          db.agentVariantPrice.deleteMany({ where: { variant: { productId: b.id } } }),
          db.productVariant.deleteMany({ where: { productId: b.id } }),
          db.agentProduct.deleteMany({ where: { productId: b.id } }),
          db.review.deleteMany({ where: { productId: b.id } }),
          db.product.delete({ where: { id: b.id } })]);
        await logOp(user, "admin.product.delete", String(b.id));
        break; }
      case "category.save": { // 类目新增/编辑：两级（大类>子类目），中葡名、图标、封面、排序、启停
        const d = b.data;
        const slug = String(d.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
        if (!slug || !d.namePt || !d.nameZh) return NextResponse.json({ error: "Preencha nome PT/ZH e slug / 请填写中葡名与 slug" }, { status: 400 });
        const parentId = d.parentId ? String(d.parentId) : null;
        if (parentId) { // 父类必须是存在的一级大类，且不能是自己
          if (parentId === d.id) return NextResponse.json({ error: "Categoria não pode ser pai de si mesma / 不能选自己做父类" }, { status: 400 });
          const parent = await db.category.findUnique({ where: { id: parentId } });
          if (!parent || parent.parentId) return NextResponse.json({ error: "Pai deve ser categoria principal / 父类必须是一级大类（只支持两级）" }, { status: 400 });
          if (d.id && await db.category.count({ where: { parentId: d.id } }) > 0)
            return NextResponse.json({ error: "Categoria com subcategorias não pode virar subcategoria / 已有子类目的大类不能降为子类目" }, { status: 400 });
        }
        const data = { slug, namePt: d.namePt, nameZh: d.nameZh, icon: d.icon || "🛍️", parentId,
          imageUrl: d.imageUrl || null, sort: Number.isFinite(parseInt(d.sort)) ? parseInt(d.sort) : 0,
          active: d.active === undefined ? true : !!d.active && d.active !== "false" };
        const dup = await db.category.findUnique({ where: { slug } });
        if (dup && dup.id !== d.id) return NextResponse.json({ error: "Slug já existe / slug 已被占用" }, { status: 400 });
        const c = d.id ? await db.category.update({ where: { id: d.id }, data }) : await db.category.create({ data });
        await logOp(user, "admin.category.save", slug);
        return NextResponse.json({ ok: true, category: c });
      }
      case "category.move": { // 类目同级排序：上移/下移一位，并把同级 sort 归一化为 10/20/30…（一级、二级均可）
        const dir = b.dir === -1 || b.dir === "-1" ? -1 : b.dir === 1 || b.dir === "1" ? 1 : 0;
        if (!b.id || !dir) return NextResponse.json({ error: "Parâmetros inválidos / 参数无效" }, { status: 400 });
        const cat = await db.category.findUnique({ where: { id: String(b.id) } });
        if (!cat) return NextResponse.json({ error: "Categoria não encontrada / 类目不存在" }, { status: 404 });
        const siblings = await db.category.findMany({ where: { parentId: cat.parentId }, orderBy: [{ sort: "asc" }, { slug: "asc" }] });
        const idx = siblings.findIndex(c => c.id === cat.id);
        const swap = idx + dir;
        if (idx < 0 || swap < 0 || swap >= siblings.length)
          return NextResponse.json({ ok: true, moved: false }); // 已在首/末位，无操作
        [siblings[idx], siblings[swap]] = [siblings[swap], siblings[idx]];
        await db.$transaction(siblings.map((c, i) => db.category.update({ where: { id: c.id }, data: { sort: (i + 1) * 10 } })));
        await logOp(user, "admin.category.move", `${cat.slug} dir=${dir}`);
        return NextResponse.json({ ok: true, moved: true }); }
      case "category.delete": {
        if (await db.category.count({ where: { parentId: b.id } }) > 0)
          return NextResponse.json({ error: "Remova as subcategorias primeiro / 请先删除或移走子类目" }, { status: 400 });
        const delCat = await db.category.delete({ where: { id: b.id } });
        await logOp(user, "admin.category.delete", delCat.slug); break; }
      case "order.update": { // 订单管理：状态流转 + 发货填物流商/单号自动生成跟踪链接与轨迹
        const before = await orderWithInvoices(b.id);
        if (!before) return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
        if ((before as any).deletedAt) return NextResponse.json({ error: "Pedido na lixeira / 订单在回收站，请先恢复再操作" }, { status: 400 });
        if (b.status === "refunded") { const deniedR = await requireAction("action:refund"); if (deniedR) return deniedR; }
        // 状态跳转校验：防跳状态/逆状态（终态不可改）
        const ORDER_FLOW: Record<string, string[]> = { created: ["paid", "cancelled"], paid: ["shipped", "refunded"],
          shipped: ["delivered", "refunded"], delivered: ["refunded"], cancelled: [], refunded: [] };
        // 已标记已退款但无 MP 退款ID：旧假成功订单，允许补退（真调 MP，幂等键固定防双退）
        const refundRepair = b.status === "refunded" && before.status === "refunded" && !before.refundId && before.total > 0;
        if (b.status && b.status !== before.status && !(ORDER_FLOW[before.status] || []).includes(b.status))
          return NextResponse.json({ error: `Transição inválida: ${before.status} -> ${b.status} / 订单状态不允许这样跳转` }, { status: 400 });
        if (b.status === "cancelled" && before.paymentStatus === "paid")
          return NextResponse.json({ error: "Pedido pago não pode só cancelar / 已付款订单不能只取消（钱不会自动退），请点「退款」走 Mercado Pago 原路退" }, { status: 400 });
        // 手动退款铁律：先真调 MP，成功才改状态；失败/处理中明确报错，绝不假成功
        // （2026-12-22 事故：此处曾只改本地状态未调 MP，后台显示成功但 MP 无退款记录）
        let mpRefund: any = null;
        if (b.status === "refunded" && (before.status !== "refunded" || refundRepair)) {
          if (before.paymentStatus !== "paid" && !refundRepair)
            return NextResponse.json({ error: "Pedido não pago / 该订单未付款，不能退款（未付款请点取消）" }, { status: 400 });
          if (before.total > 0) {
            mpRefund = await refundPayment(before.paymentId || "", before.total, before.total, `refund-order-${before.code}`);
            if (!mpRefund.ok) {
              if (mpRefund.refundId || mpRefund.status)
                await db.order.update({ where: { id: b.id }, data: {
                  refundId: mpRefund.refundId || before.refundId, refundStatus: mpRefund.status || "failed",
                  refundAmount: mpRefund.amount ?? before.total } }).catch(() => {});
              await logOp(user, "admin.order.refund.failed",
                `${before.code} mp=R$${before.total} pending=${!!mpRefund.pending} status=${mpRefund.status || "-"} refundId=${mpRefund.refundId || "-"} err=${String(mpRefund.error || "").slice(0, 200)}`);
              return NextResponse.json({ error: mpRefund.error, pending: !!mpRefund.pending, mpRefund },
                { status: mpRefund.pending ? 202 : 502 });
            }
          } else {
            mpRefund = { ok: true, demo: false, status: "wallet_restored", amount: 0,
              message: "MP实付为0（钱包/礼品卡全额抵扣），余额恢复即退款" };
          }
          if (refundRepair) {
            const repaired = await db.order.update({ where: { id: b.id }, data: {
              paymentStatus: "refunded", refundId: mpRefund.refundId || before.refundId,
              refundStatus: mpRefund.status || "refunded", refundAmount: mpRefund.amount ?? before.total,
              refundedAt: new Date() } });
            await logOp(user, "admin.order.refund.repair",
              `${before.code} mp=R$${before.total} status=${mpRefund.status || "-"} refundId=${mpRefund.refundId || "-"} mode=${mpRefund.mode || "-"}`);
            notifyCustomer(repaired, "tplRefundDone", { amount: String(before.total) }).catch(() => {});
            return NextResponse.json({ ok: true, order: repaired, mpRefund, repaired: true,
              message: `补退成功：Mercado Pago 已退款 R$${before.total.toFixed(2)}${mpRefund.refundId ? `（退款ID ${mpRefund.refundId}）` : ""}` });
          }
        }
        // 发货流水线守卫：开票→打单→发货，不能跳步（跳过开票开关开启时免开票，但仍须先打单）
        if (b.status === "shipped" && before.status !== "shipped") {
          const guardErr = pipelineGuard("ship", before, await shipSkipInvoice());
          if (guardErr) return NextResponse.json({ error: guardErr }, { status: 400 });
        }
        const carrier = b.carrier || before.carrier || "correios";
        const trackingCode = b.trackingCode !== undefined && b.trackingCode !== "" ? String(b.trackingCode).trim() : before.trackingCode;
        if (b.status === "shipped" && !trackingCode)
          return NextResponse.json({ error: "Informe o código de rastreio / 发货必须填写物流单号" }, { status: 400 });
        if (trackingCode) { // 运单号查重（忽略大小写/空格）
          const norm = trackingCode.replace(/\s/g, "").toUpperCase();
          const others = await db.order.findMany({ where: { trackingCode: { not: null }, NOT: { id: b.id } }, select: { code: true, trackingCode: true } });
          const dup = others.find(o => (o.trackingCode || "").replace(/\s/g, "").toUpperCase() === norm);
          if (dup) return NextResponse.json({ error: `Rastreio já usado no pedido ${dup.code} / 物流单号已用于订单 ${dup.code}` }, { status: 400 });
        }
        const updOrder = await db.order.updateMany({ where: { id: b.id, status: before.status }, data: { status: b.status, trackingCode, carrier,
          trackingUrl: trackingCode ? await resolveTrackingUrl(carrier, trackingCode) : before.trackingUrl,
          shippedAt: b.status === "shipped" && !before.shippedAt ? new Date() : undefined,
          deliveredAt: b.status === "delivered" && !before.deliveredAt ? new Date() : undefined,
          paymentStatus: b.status === "paid" || b.status === "shipped" || b.status === "delivered" ? "paid" : b.status === "refunded" ? "refunded" : undefined,
          ...(b.status === "refunded" && mpRefund ? { refundId: mpRefund.refundId || undefined,
            refundStatus: mpRefund.status || "refunded", refundAmount: mpRefund.amount ?? before.total,
            refundedAt: new Date() } : {}) } });
        if (!updOrder.count) return NextResponse.json({ error: "Status já alterado / 订单状态已被更改，请刷新" }, { status: 409 });
        const order = await db.order.findUnique({ where: { id: b.id } });
        if (b.status === "shipped" && before.status !== "shipped") {
          const addr = JSON.parse(before.addressJson || "{}");
          if (carrier === "correios" && await correiosConfigured()) syncTracking(order.id).catch(() => {});
          else await addDemoTracking(order.id, addr.city ? `${addr.city}/${addr.uf || ""}` : "", carrier);
          await notifyAgentBySlug(order.agentSlug, `Pedido ${order.code} enviado`, `订单 ${order.code} 已发货`,
            `Rastreio ${trackingCode} (${carrier})`, `物流单号 ${trackingCode}（${carrier}）`);
        }
        if (b.status === "delivered" && before.status !== "delivered")
          await db.trackingEvent.create({ data: { orderId: order.id, status: "delivered", source: "manual",
            titlePt: "Objeto entregue ao destinatário", titleZh: "已送达签收" } });
        if (b.status === "shipped" && before.status !== "shipped") notifyCustomer(order, "tplOrderShipped").catch(() => {});
        if (b.status === "delivered" && before.status !== "delivered") notifyCustomer(order, "tplOrderDelivered").catch(() => {});
        await logOp(user, "admin.order.update", `${order.code} ${before.status}->${b.status}`);
        // 佣金签收+7天退货期后才可提现；退款冲回
        if (b.status === "delivered" && before.status !== "delivered")
          await scheduleCommissionAvailability(b.id, order.deliveredAt || new Date());
        let invoiceCancel: any = null;
        if (b.status === "refunded" && before.status !== "refunded") {
          await deductCommissionOnRefund(b.id, before.total + before.walletUsed + before.giftCardUsed, before.code);
          await restoreOrderWalletGift(before).catch(() => {}); // 钱包/礼品卡抵扣恢复（幂等；MP 部分已在改状态前真退款成功）
          notifyCustomer(order, "tplRefundDone", { amount: String(before.total) }).catch(() => {});
          invoiceCancel = await cancelInvoicesForRefund(b.id, { fullRefund: true }).catch(() => null); // 已开票自动取消NF-e
        }
        if (b.status === "paid" && before.status !== "paid") await maybeAutoIssue(b.id);
        if (["paid", "shipped", "delivered"].includes(b.status) && before.stockReserved)
          await db.order.update({ where: { id: b.id }, data: { stockReserved: false, reservedUntil: null } }); // 支付确认
        if (b.status === "cancelled") { await releaseReservation(b.id, "cancel");
          // 已付款订单取消：预留已转正式扣减，钱包/礼品卡抵扣在此恢复（幂等）；MP 实付部分需商家退款
          if (before.paymentStatus === "paid") await restoreOrderWalletGift(before).catch(() => {});
          await unfreezeOrderFunds(b.id, before.code);
          await db.commission.updateMany({ where: { orderId: b.id, status: { in: ["pending", "available", "frozen"] } }, data: { status: "reversed", frozenFrom: null } }); }
        return NextResponse.json({ ok: true, order, invoiceCancel, mpRefund,
          ...(b.status === "refunded" ? { message: `退款成功：Mercado Pago 已退 R$${before.total.toFixed(2)}${mpRefund?.refundId ? `（退款ID ${mpRefund.refundId}，状态 ${mpRefund.status || "-"}）` : ""}` } : {}) });
      }
      case "agent.create": { // 商家手动创建代理：创建即实名+代理双通过，生成店铺链接与三级域名，首次登录强制改密
        const d = b.data || {};
        const name = String(d.name || "").trim().replace(/\s+/g, " ");
        const email = String(d.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 3 || /^\d+$/.test(name))
          return NextResponse.json({ error: "Confira nome completo e e-mail / 请填写代理真实姓名和正确邮箱" }, { status: 400 });
        if (isDisposableEmail(email))
          return NextResponse.json({ error: "Use um e-mail permanente / 请使用长期邮箱，一次性邮箱不受理" }, { status: 400 });
        const phone = validateBrPhone(d.phone);
        if (!phone.ok) return NextResponse.json({ error: "WhatsApp obrigatório (DDD + número) / 必须填写巴西 WhatsApp 手机号（区号+号码）" }, { status: 400 });
        const doc = validateDocument(d.documentType || (String(d.document || "").replace(/\D/g, "").length === 14 ? "cnpj" : "cpf"), d.document);
        if (!doc.ok) return NextResponse.json({ error: doc.error, code: "DOCUMENT" }, { status: 400 });
        const pw = validatePassword(d.password);
        if (!pw.ok) return NextResponse.json({ error: pw.error, code: "WEAK_PASSWORD" }, { status: 400 });
        const level = ["bronze", "silver", "gold"].includes(d.level) ? d.level : "bronze";
        let commissionRate: number;
        if (d.commissionRate !== undefined && d.commissionRate !== null && d.commissionRate !== "") {
          const v = parseFloat(d.commissionRate);
          commissionRate = v > 1 ? v / 100 : v; // 表单填百分比（如 18），也兼容小数（0.18）
          if (!(commissionRate >= 0 && commissionRate <= 0.25))
            return NextResponse.json({ error: "Comissão inválida (0–25%) / 佣金率无效，手动创建代理佣金上限 25%（与黄金级一致），请填 0–25 的百分比" }, { status: 400 });
        } else {
          const cfg = await db.agentLevelConfig.findUnique({ where: { level } }).catch(() => null);
          commissionRate = Math.min(0.25, cfg?.commissionRate ?? ({ bronze: 0.10, silver: 0.18, gold: 0.25 } as Record<string, number>)[level]);
        }
        if (await db.user.findUnique({ where: { email } }))
          return NextResponse.json({ error: "E-mail já cadastrado / 该邮箱已注册，请换一个或让代理直接登录" }, { status: 400 });
        if (await db.user.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.userDocument) }) || await db.agentProfile.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument) }))
          return NextResponse.json({ error: "CPF/CNPJ já cadastrado / 该 CPF/CNPJ 已注册（一证一号）" }, { status: 400 });
        const storeName = String(d.storeName || "").trim() || name;
        const slugify = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
        let base = slugify(String(d.slug || "")) || slugify(storeName) || slugify(name) || "loja";
        if (base.length < 3) base = `${base}-loja`;
        // slug 与三级域名前缀同名且全局唯一（与代理自改前缀的占用规则一致），冲突自动加序号
        let slug = base, subdomain = validSubdomain(slug) ? slug : `${slug}-loja`;
        for (let i = 2; await db.agentProfile.findFirst({ where: { OR: [{ slug }, { subdomain: slug }, { slug: subdomain }, { subdomain }] } }); i++) {
          slug = `${base}-${i}`; subdomain = validSubdomain(slug) ? slug : `${slug}-loja`;
        }
        const created = await db.$transaction(async (tx) => {
          const userDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.userDocument);
          const agentDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.agentDocument);
          const u = await tx.user.create({ data: { email, name, passwordHash: hashPassword(String(d.password)), role: "agent",
            phone: phone.digits, document: userDocPair.cipher, documentBlindIndex: userDocPair.blindIndex, documentType: doc.type,
            mustChangePassword: true, emailVerifiedAt: new Date() } }); // 商家代开：邮箱视为已验证，首次登录强制改初始密码
          const p = await tx.agentProfile.create({ data: { userId: u.id, slug, subdomain, storeName,
            level, commissionRate, status: "approved", identityStatus: "approved",
            identitySubmittedAt: new Date(), identityReviewedAt: new Date(),
            document: agentDocPair.cipher, documentBlindIndex: agentDocPair.blindIndex, documentType: doc.type, whatsapp: phone.digits,
            inviteCode: `PM-${u.id.slice(-8).toUpperCase()}` } }); // cuid 前缀同毫秒易撞，取尾段
          return { u, p };
        });
        await logOp(user, "admin.agent.create", `${email} /loja/${slug} ${level} ${(commissionRate * 100).toFixed(0)}%`);
        return NextResponse.json({ ok: true,
          agent: { id: created.p.id, slug, storeName, level, commissionRate },
          storePath: `/loja/${slug}`, subdomainUrl: `https://${subdomain}.${mainDomain()}` }); }
      case "agent.review": {
        const target = await db.agentProfile.findUnique({ where: { id: b.id } });
        if (!target) return NextResponse.json({ error: "Revendedor não encontrado" }, { status: 404 });
        if (b.status === "approved" && target.identityStatus !== "approved")
          return NextResponse.json({ error: "Aprove a identidade (CPF/CNPJ + documento) antes de liberar o revendedor / 必须先通过实名审核" }, { status: 400 });
        if (b.commissionRate !== undefined && !(parseFloat(b.commissionRate) >= 0 && parseFloat(b.commissionRate) <= 0.25))
          return NextResponse.json({ error: "Comissão inválida (0–25%) / 佣金率须在 0–25% 之间" }, { status: 400 });
        await db.agentProfile.update({ where: { id: b.id }, data: { status: b.status,
          ...(b.status === "approved" && !target.subdomain ? { subdomain: target.slug } : {}), level: b.level || undefined,
          commissionRate: b.commissionRate !== undefined ? parseFloat(b.commissionRate) : undefined } });
        // 审核通过（首次开通）：首次登录强制改密，太简单拒绝，改完才进代理后台
        if (b.status === "approved" && target.status !== "approved")
          await db.user.update({ where: { id: target.userId }, data: { mustChangePassword: true } });
        await logOp(user, "admin.agent.review", `${b.id} -> ${b.status}`); break; }
      case "agent.identity.review": {
        if (!["approved", "rejected", "needs_supplement"].includes(b.status)) return NextResponse.json({ error: "Status inválido" }, { status: 400 });
        if (b.status !== "approved" && !String(b.reason || "").trim())
          return NextResponse.json({ error: "Informe o motivo / 未通过或需补充必须填写原因" }, { status: 400 });
        const target = await db.agentProfile.findUnique({ where: { id: b.id } });
        if (!target) return NextResponse.json({ error: "Revendedor não encontrado" }, { status: 404 });
        const autoOpen = b.status === "approved" && target.faceStatus === "passed" && target.status !== "approved";
        await db.agentProfile.update({ where: { id: b.id }, data: {
          identityStatus: b.status, identityRejectReason: b.status !== "approved" ? String(b.reason).trim() : null,
          identityReviewedAt: new Date(), ...(b.status !== "approved" ? { status: "pending" } : {}),
          ...(autoOpen ? { status: "approved", subdomain: target.subdomain || target.slug } : {}) } });
        if (autoOpen) await db.user.update({ where: { id: target.userId }, data: { mustChangePassword: true } });
        await db.notification.create({ data: { agentId: target.id, userId: target.userId, audience: "agent", type: "agent_identity_review", link: "/agent/identidade",
          titlePt: b.status === "approved" ? "Identidade aprovada" : b.status === "needs_supplement" ? "Complemento necessário" : "Identidade não aprovada",
          titleZh: b.status === "approved" ? (autoOpen ? "代理已开通" : "实名已通过") : b.status === "needs_supplement" ? "需补充资料" : "实名未通过",
          bodyPt: b.status === "approved" ? (autoOpen ? "Seu acesso de revendedor foi liberado." : "Falta a verificação facial manual.") : String(b.reason || ""),
          bodyZh: b.status === "approved" ? (autoOpen ? "代理权限已自动开通，可选品铺货。" : "还差人脸人工审核。") : String(b.reason || "") } }).catch(() => {});
        await logOp(user, "admin.agent.identity.review", `${target.slug} -> ${b.status}${autoOpen ? " auto-open" : ""}`); break; }
      case "agent.domain.review": {
        if (!["approved", "rejected"].includes(b.status)) return NextResponse.json({ error: "Status inválido" }, { status: 400 });
        if (b.status === "rejected" && !String(b.reason || "").trim())
          return NextResponse.json({ error: "Informe o motivo da rejeição / 驳回必须填写原因" }, { status: 400 });
        const target = await db.agentProfile.findUnique({ where: { id: b.id } });
        if (!target?.customDomain) return NextResponse.json({ error: "Sem domínio solicitado / 该代理未提交域名" }, { status: 400 });
        if (b.status === "approved" && target.identityStatus !== "approved")
          return NextResponse.json({ error: "Identidade não aprovada / 实名未通过不能开通独立域名" }, { status: 400 });
        await db.agentProfile.update({ where: { id: b.id }, data: {
          domainStatus: b.status, domainRejectReason: b.status === "rejected" ? String(b.reason).trim() : null,
          domainReviewedAt: new Date(), sslStatus: b.status === "approved" ? (target.sslStatus === "active" ? "active" : "pending") : "none" } });
        await logOp(user, "admin.agent.domain.review", `${target.customDomain} -> ${b.status}`); break; }
      case "agent.domain.ssl": {
        if (!["pending", "active", "failed"].includes(b.sslStatus)) return NextResponse.json({ error: "Status SSL inválido" }, { status: 400 });
        await db.agentProfile.update({ where: { id: b.id }, data: { sslStatus: b.sslStatus } });
        await logOp(user, "admin.agent.domain.ssl", `${b.id} -> ${b.sslStatus}`); break; }
      case "withdrawal.review": {
        const deniedW = await requireAction("action:withdrawalReview"); if (deniedW) return deniedW;
        const r = await reviewAgentWithdrawal(user, b.id, b.status);
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
        break;
      }
      case "withdrawal.bulkReview": {
        const deniedW = await requireAction("action:withdrawalReview"); if (deniedW) return deniedW;
        return bulkReviewWithdrawals(user, "agent", b.ids, b.status, b.reason); }
      case "customerWithdrawal.review": {
        const deniedW = await requireAction("action:withdrawalReview"); if (deniedW) return deniedW;
        const r = await reviewCustomerWithdrawal(user, b.id, b.status, b.reason);
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
        break;
      }
      case "customerWithdrawal.bulkReview": {
        const deniedW = await requireAction("action:withdrawalReview"); if (deniedW) return deniedW;
        return bulkReviewWithdrawals(user, "customer", b.ids, b.status, b.reason); }
      case "coupon.save": {
        const d = b.data;
        if (!(parseFloat(d.value) > 0) || (d.type === "percent" && parseFloat(d.value) > 100)) return NextResponse.json({ error: "Valor do cupom inválido / 优惠券面额无效" }, { status: 400 });
        const usageLimit = d.usageLimit ? parseInt(d.usageLimit) : null;
        if (usageLimit !== null && !(usageLimit > 0)) return NextResponse.json({ error: "Limite de uso inválido / 优惠券可用次数须为正整数（留空不限）" }, { status: 400 });
        const expiresAt = d.expiresAt ? new Date(d.expiresAt) : null;
        if (expiresAt && isNaN(expiresAt.getTime())) return NextResponse.json({ error: "Data de validade inválida / 优惠券到期时间无效" }, { status: 400 });
        const startsAt = d.startsAt ? new Date(d.startsAt) : null;
        const c = d.id ? await db.coupon.update({ where: { id: d.id }, data: { code: d.code.toUpperCase(), type: d.type, value: parseFloat(d.value), minOrder: parseFloat(d.minOrder || 0), active: !!d.active, usageLimit, expiresAt, startsAt } })
          : await db.coupon.create({ data: { code: d.code.toUpperCase(), type: d.type, value: parseFloat(d.value), minOrder: parseFloat(d.minOrder || 0), active: d.active === undefined ? true : !!d.active, usageLimit, expiresAt, startsAt } });
        await logOp(user, "admin.coupon.save", `${c.code} ${c.type} ${c.value} limit=${usageLimit ?? "-"} expires=${expiresAt?.toISOString() ?? "-"}`);
        return NextResponse.json({ ok: true, coupon: c });
      }
      case "coupon.delete": { const dc = await db.coupon.delete({ where: { id: b.id } });
        await logOp(user, "admin.coupon.delete", dc.code); break; }
      case "material.save": {
        const d = b.data;
        const guard = await guardCompliance({ texts: [d.titlePt, d.titleZh, d.contentPt, d.contentZh], scene: "material", actorRole: "admin", actorName: user.email });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const m = d.id ? await db.material.update({ where: { id: d.id }, data: d }) : await db.material.create({ data: d });
        return NextResponse.json({ ok: true, material: m });
      }
      case "material.delete": { const dm = await db.material.delete({ where: { id: b.id } });
        await logOp(user, "admin.material.delete", `${dm.id} ${dm.titleZh || dm.titlePt}`); break; }
      case "section.save": {
        const d = b.data;
        const s = d.id ? await db.homepageSection.update({ where: { id: d.id }, data: { type: d.type, titlePt: d.titlePt || "", titleZh: d.titleZh || "", imageUrl: d.imageUrl || null, linkUrl: d.linkUrl || null, layout: d.layout || "grid4", categorySlug: d.categorySlug || null, videoUrl: d.videoUrl || null, visible: !!d.visible } })
          : await db.homepageSection.create({ data: { type: d.type, titlePt: d.titlePt || "", titleZh: d.titleZh || "", imageUrl: d.imageUrl || null, linkUrl: d.linkUrl || null, layout: d.layout || "grid4", categorySlug: d.categorySlug || null, videoUrl: d.videoUrl || null, visible: true, sort: parseInt(d.sort || 99) } });
        return NextResponse.json({ ok: true, section: s });
      }
      case "section.delete": { const ds = await db.homepageSection.delete({ where: { id: b.id } });
        await logOp(user, "admin.section.delete", `${ds.id} ${ds.type} ${ds.titleZh || ds.titlePt}`); break; }
      case "section.reorder":
        for (let i = 0; i < b.ids.length; i++) await db.homepageSection.update({ where: { id: b.ids[i] }, data: { sort: i } });
        break;
      case "section.template": {
        // 套用首页模板：重建栏目组合
        const templates: Record<string, any[]> = {
          poster: [["hero", "Coleção PEIRUMAN", "PEIRUMAN 全新系列"], ["categories", "Categorias", "品类"], ["featured", "Mais vendidos", "爆款推荐"], ["banner", "Ofertas da semana", "本周特惠"], ["new", "Novidades", "新品上市"]],
          clean: [["hero", "Essenciais do dia a dia", "日常必备好物"], ["featured", "Favoritos", "人气之选"], ["categories", "Comprar por categoria", "按品类选购"]],
          promo: [["banner", "🔥 Ofertas relâmpago", "🔥 限时秒杀"], ["featured", "Top vendas", "销量TOP"], ["hero", "Até 10% OFF no Pix", "Pix付款9折"], ["new", "Acabou de chegar", "刚刚上新"]],
        };
        const list = templates[b.template] || templates.poster;
        await db.homepageSection.deleteMany();
        for (let i = 0; i < list.length; i++)
          await db.homepageSection.create({ data: { type: list[i][0], titlePt: list[i][1], titleZh: list[i][2], sort: i, visible: true } });
        break;
      }
      case "settings.save": {
        // 键白名单：只允许非密钥设置键经此接口保存；密钥类键（token/secret/password/apikey 等）
        // 拒绝经此接口变更，走专用保存（payment.save/logistics.save/nfe.save/infra.save/secrets.save）。
        // 设置页表单会回传全部已有键：未变更的未知/密钥占位值跳过不报错，保证正常保存不坏。
        const SETTINGS_WHITELIST = new Set([
          "storeName","logoUrl","primaryColor","footerText","announcementPt","announcementZh","theme",
          "pixDiscountPercent","heroEyebrowPt","heroEyebrowZh","heroTitlePt","heroTitleZh","heroSubPt","heroSubZh",
          "heroBtnPt","heroBtnZh","heroImageUrl","themeEyebrowPt","themeEyebrowZh","themeTitlePt","themeTitleZh",
          "themeSubPt","themeSubZh","themeBtnPt","themeBtnZh",
          "companyName","companyAddress","cnpj","address","serviceHours","supportEmail","whatsapp","certName","certUrl",
          "googleAnalyticsId","googleAdsId","metaPixelId","tiktokPixelId","metaAppId","instagramAccountId",
          "whatsappPhoneNumberId","instagramUrl","tiktokUrl","facebookUrl","instagramUsername",
          "aiVideoEndpoint","aiImageEndpoint","maintenanceMode","paymentTimeoutMinutes","pauseOrders","pauseRegister",
          "maintenanceNoticePt","maintenanceNoticeZh","forceEmailVerification","commissionWaitDays","withdrawMin","withdrawDailyLimit",
          "maxDiscountRate","agreementVersion","agentPaidPlanEnabled","agentPaidPlanPrice","agentPaidCommissionBonus",
          "agentFreeAiQuota","agentPaidAiQuota","agentPaidWithdrawWaitDays","faceProvider","faceEndpoint","faceThreshold",
          "nfeCnpj","nfeIe","nfeEnv","nfeAutoIssue","nfeCsosn","nfeCfopInState","nfeCfopOutState","nfeCertConfigured",
          "tplOrderCreated","tplOrderShipped","tplOrderDelivered","tplReturnUpdate","tplOrderPaid","tplReturnApproved",
          "tplReturnRejected","tplWithdrawalPaid","tplWithdrawalRejected",
          "smtpHost","smtpPort","smtpUser","smtpFrom","smtpSecure","cdnBaseUrl","taxRegime","taxRatePercent",
          "simplesBracket","siteUrl","freightFreeThreshold","warehouseCity","invoiceIssuer",
          "homeSectionOrder","homePosterOrder","homePosterHidden","homeModuleConfig","parceirosConfig","activityConfig",
          "topicModaEyebrowPt","topicModaEyebrowZh","topicModaTitlePt","topicModaTitleZh","topicModaSubPt","topicModaSubZh","topicModaBtnPt","topicModaBtnZh","topicModaImageUrl","topicTechEyebrowPt","topicTechEyebrowZh","topicTechTitlePt","topicTechTitleZh","topicTechSubPt","topicTechSubZh","topicTechBtnPt","topicTechBtnZh","topicTechImageUrl","topicOutdoorEyebrowPt","topicOutdoorEyebrowZh","topicOutdoorTitlePt","topicOutdoorTitleZh","topicOutdoorSubPt","topicOutdoorSubZh","topicOutdoorBtnPt","topicOutdoorBtnZh","topicOutdoorImageUrl","topicActivityEyebrowPt","topicActivityEyebrowZh","topicActivityTitlePt","topicActivityTitleZh","topicActivitySubPt","topicActivitySubZh","topicActivityBtnPt","topicActivityBtnZh","topicActivityImageUrl","brandEyebrowPt","brandEyebrowZh","brandTitlePt","brandTitleZh","brandSubPt","brandSubZh","brandBtnPt","brandBtnZh","brandImageUrl","brandLinkUrl","agentEyebrowPt","agentEyebrowZh","agentTitlePt","agentTitleZh","agentSubPt","agentSubZh","agentBtnPt","agentBtnZh","agentImageUrl","agentLinkUrl",
          "agentCouponAutoApprove","agentPromoAutoApprove","agentMaterialReview","shipSkipInvoice",
          "mpEnabled","mpMode","mpPixEnabled","mpCardEnabled","mpBoletoEnabled","mpPublicKey","mpPublicKeyTest","mpPublicKeyLive",
          "mpAccountId","mpAccountName","mpAccountEmail","mpAccountSite",
          "correiosEnabled","correiosUser","correiosContract","correiosCard",
          "domainCheckedAt","domainDnsStatus","domainHttpsStatus","cnameTarget","serverIp","mainDomain",
        ]);
        const SECRET_KEY = /token|secret|password|apikey|api_key|accesskey/i;
        const dataIn = (b.data || {}) as Record<string, unknown>;
        const existingRows = await db.siteSetting.findMany({ where: { key: { in: Object.keys(dataIn) } } });
        const existing = new Map(existingRows.map(r => [r.key, r.value]));
        for (const [key, raw] of Object.entries(dataIn)) {
          const value = String(raw ?? "");
          if (value === "__SET__") continue; // 密钥占位符=不修改
          if (SECRET_KEY.test(key)) {
            if (value === "" || value === existing.get(key)) continue; // 未变更透传
            return NextResponse.json({ error: `密钥类设置 ${key} 不能经通用设置接口保存，请在对应专用配置页填写（支付/物流/NF-e/基础设施/密钥）/ Chave secreta deve ser salva na página dedicada` }, { status: 403 });
          }
          if (!SETTINGS_WHITELIST.has(key)) {
            if (value === (existing.get(key) ?? "")) continue; // 历史键未变更透传，不破坏表单保存
            return NextResponse.json({ error: `设置键 ${key} 不在白名单内，拒绝保存 / Chave de configuração não permitida` }, { status: 403 });
          }
        }
        // Pix 折扣百分比校验：留空=默认10，0=关闭，须为 0-100 的数字
        if (b.data && "pixDiscountPercent" in b.data) {
          const rawPix = String(b.data.pixDiscountPercent ?? "").trim();
          const pixNum = rawPix === "" ? 10 : Number(rawPix.replace(/%$/, "").replace(",", "."));
          if (!Number.isFinite(pixNum) || pixNum < 0 || pixNum > 100)
            return NextResponse.json({ error: "Pix折扣百分比须填 0-100 的数字（默认10，填0关闭）" }, { status: 400 });
          b.data.pixDiscountPercent = formatPixDiscountPercent(normalizePixDiscountPercent(pixNum));
        }
        // 首页分区顺序：只接受 new/hot/underwear/socks，缺的自动补齐、重复去重
        if (b.data && "homeSectionOrder" in b.data)
          b.data.homeSectionOrder = parseHomeSectionOrder(String(b.data.homeSectionOrder ?? "")).join(",");
        if (b.data && "homePosterOrder" in b.data)
          b.data.homePosterOrder = parseHomePosterOrder(String(b.data.homePosterOrder ?? "")).join(",");
        if (b.data && "homePosterHidden" in b.data)
          b.data.homePosterHidden = [...parseHomePosterHidden(String(b.data.homePosterHidden ?? ""))].join(",");
        if (b.data && "homeModuleConfig" in b.data)
          b.data.homeModuleConfig = serializeHomeModuleConfig(parseHomeModuleConfig(String(b.data.homeModuleConfig ?? "")));
        // 代理落地页配置：只接受合法 JSON 且限长，存规范化后的版本（坏字段回退默认、视频域名校验在 parse 内）
        if (b.data && "parceirosConfig" in b.data) {
          const rawParceiros = String(b.data.parceirosConfig ?? "");
          if (rawParceiros.length > 65536)
            return NextResponse.json({ error: "代理落地页配置过长（上限 64KB）/ Configuração muito longa" }, { status: 400 });
          try { JSON.parse(rawParceiros || "{}"); }
          catch { return NextResponse.json({ error: "代理落地页配置不是合法 JSON / JSON inválido" }, { status: 400 }); }
          b.data.parceirosConfig = JSON.stringify(parseParceirosConfig(rawParceiros));
        }
        if (b.data && "activityConfig" in b.data) {
          const rawAct = String(b.data.activityConfig ?? "");
          if (rawAct.length > 16384) return NextResponse.json({ error: "特惠配置过长 / Configuração muito longa" }, { status: 400 });
          try { JSON.parse(rawAct || "{}"); } catch { return NextResponse.json({ error: "特惠配置不是合法 JSON / JSON inválido" }, { status: 400 }); }
          b.data.activityConfig = JSON.stringify(parseActivityConfig(rawAct));
        }
        const savedKeys: string[] = [];
        for (const [key, raw] of Object.entries(b.data as Record<string, string>)) {
          if (String(raw) === "__SET__" || SECRET_KEY.test(key) || !SETTINGS_WHITELIST.has(key)) continue;
          const value = key === "theme" ? normalizeTheme(String(raw)) : raw; // 主题白名单
          await saveSetting(key, String(value));
          savedKeys.push(key);
        }
        await logOp(user, "admin.settings.save", savedKeys.join(",")); break; }
      case "secrets.save": { // 密钥专用保存：仅超级管理员，白名单密钥键，只写不回显，空值=不修改，CLEAR=清除
        if (user.adminRole && user.adminRole !== "super")
          return NextResponse.json({ error: "只有超级管理员能保存密钥类设置" }, { status: 403 });
        const SECRET_WHITELIST = ["whatsappToken","whatsappVerifyToken","whatsappAppSecret","metaAppSecret",
          "metaSystemUserToken","facebookPageToken","tiktokToken","aiVideoApiKey","aiImageApiKey","cronSecret",
          "faceApiKey","focusNfeToken","focusNfeTokenHomologation","smtpPassword",
          "mpAccessToken","mpAccessTokenTest","mpAccessTokenLive","mpWebhookSecret","correiosPassword"];
        const saved: string[] = [];
        for (const key of SECRET_WHITELIST) {
          const v = b.data?.[key];
          if (v === undefined || v === "" || v === "__SET__") continue;
          const value = v === "CLEAR" ? "" : String(v);
          await saveSetting(key, value);
          saved.push(key);
        }
        await logOp(user, "admin.secrets.save", saved.join(",")); // 只记键名，不记值
        break; }
      case "pricing.product": { // 单品价格体系：等级价/限价/佣金率
        const d = b.data;
        if (!(parseFloat(d.price) > 0) || !(parseFloat(d.agentPrice) > 0) || parseFloat(d.commissionRate || 0.1) < 0 || parseFloat(d.commissionRate || 0.1) > 0.5)
          return NextResponse.json({ error: "Preços devem ser >0 e comissão 0-50% / 价格须大于0，佣金率0-50%" }, { status: 400 });
        await db.product.update({ where: { id: d.id }, data: {
          costPrice: parseFloat(d.costPrice) || 0, price: parseFloat(d.price), compareAtPrice: parseFloat(d.compareAtPrice) > parseFloat(d.price) ? parseFloat(d.compareAtPrice) : null, agentPrice: parseFloat(d.agentPrice),
          agentPriceSilver: d.agentPriceSilver ? parseFloat(d.agentPriceSilver) : null,
          agentPriceGold: d.agentPriceGold ? parseFloat(d.agentPriceGold) : null,
          minSellPrice: d.minSellPrice ? parseFloat(d.minSellPrice) : null,
          commissionRate: parseFloat(d.commissionRate || 0.1) } });
        await logOp(user, "admin.pricing.product", d.id); break; }
      case "level.save": { // 代理等级配置
        const d = b.data;
        if (!(parseFloat(d.commissionRate || 0.1) >= 0 && parseFloat(d.commissionRate || 0.1) <= 0.5)
            || !(parseFloat(d.teamRate || 0.03) >= 0 && parseFloat(d.teamRate || 0.03) <= 0.2))
          return NextResponse.json({ error: "Comissão 0–50%, equipe 0–20% / 等级佣金率须 0–50%、团队分成 0–20%" }, { status: 400 });
        const data = { namePt: d.namePt, nameZh: d.nameZh, commissionRate: parseFloat(d.commissionRate || 0.1),
          teamRate: parseFloat(d.teamRate || 0.03), minSales: parseFloat(d.minSales || 0),
          benefitsPt: d.benefitsPt || "", benefitsZh: d.benefitsZh || "" };
        await db.agentLevelConfig.upsert({ where: { level: d.level }, update: data, create: { level: d.level, ...data } });
        // 同步该等级代理佣金率
        await db.agentProfile.updateMany({ where: { level: d.level }, data: { commissionRate: data.commissionRate } });
        await logOp(user, "admin.level.save", d.level); break; }
      case "promotion.review": // 营销活动总控审核
        await db.promotion.update({ where: { id: b.id }, data: { status: b.status } });
        await logOp(user, "admin.promotion.review", `${b.id} -> ${b.status}`); break;
      case "promotion.save": { // 商家自建活动
        const d = b.data;
        const promoErr = validatePromotion(d);
        if (promoErr) return NextResponse.json({ error: promoErr }, { status: 400 });
        const guard = await guardCompliance({ texts: [d.titlePt, d.titleZh], scene: "promotion", actorRole: "admin", actorName: user.email });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const data = { type: d.type || "full_reduction", titlePt: d.titlePt || "", titleZh: d.titleZh || "",
          threshold: parseFloat(d.threshold || 0), discount: parseFloat(d.discount || 0),
          bundlePrice: d.bundlePrice ? parseFloat(d.bundlePrice) : null,
          productIdsJson: JSON.stringify(d.productIds || []),
          startsAt: d.startsAt ? new Date(d.startsAt) : null, endsAt: d.endsAt ? new Date(d.endsAt) : null, status: "approved" };
        if (d.id) await db.promotion.update({ where: { id: d.id }, data }); else await db.promotion.create({ data });
        break; }
      case "promotion.delete": { const dp2 = await db.promotion.delete({ where: { id: b.id } });
        await logOp(user, "admin.promotion.delete", `${dp2.id} ${dp2.titleZh || dp2.titlePt}`); break; }
      case "coupon.review":
        await db.coupon.update({ where: { id: b.id }, data: { status: b.status, active: b.status === "approved" } });
        await logOp(user, "admin.coupon.review", `${b.id} -> ${b.status}`); break;
      case "settlement.review": { // 状态机：settled -> paid（已付款锁定，不可回退/乱跳）
        const curS = await db.settlement.findUnique({ where: { id: b.id } });
        if (!curS) return NextResponse.json({ error: "Liquidação não encontrada / 结算单不存在" }, { status: 404 });
        if (!(curS.status === "settled" && b.status === "paid"))
          return NextResponse.json({ error: `Transição inválida ${curS.status}→${b.status} / 结算单只能从已结算标记为已付款` }, { status: 400 });
        const claimedS = await db.settlement.updateMany({ where: { id: b.id, status: "settled" }, data: { status: "paid" } });
        if (!claimedS.count) return NextResponse.json({ error: "Status já alterado / 结算单状态已被更改，请刷新" }, { status: 409 });
        await logOp(user, "admin.settlement.review", `${curS.id} ${curS.period} settled->paid R$${curS.commissionAmount}`);
        break; }
      case "adminUser.save": { // 角色权限：创建/编辑商家子账号（R-A06：管理员不再设初始密码）
        const d = b.data || {};
        if (user.adminRole && user.adminRole !== "super") return NextResponse.json({ error: "只有超级管理员能管理员工账号" }, { status: 403 });
        if (d.password) return NextResponse.json({ error: "管理员不能再为员工设置密码：新建员工凭一次性激活链接自己设密码；存量员工点「强制重置」发激活链接 / Senha inicial não é mais definida pelo admin", code: "STAFF_PASSWORD_BY_ACTIVATION" }, { status: 400 });
        const knownPerms = new Set<string>([...PERMISSIONS.map(x => x[0]), ...ACTION_PERMISSIONS.map(x => x[0])]);
        const perms = JSON.stringify([...new Set((Array.isArray(d.permissions) ? d.permissions : []).map(String).filter((x: string) => knownPerms.has(x)))]);
        if (d.id) {
          const targetU = await db.user.findUnique({ where: { id: d.id } });
          if (!targetU || targetU.role !== "admin") return NextResponse.json({ error: "员工账号不存在" }, { status: 404 });
          const adminRole = ["super", "operator", "support", "marketing", "finance"].includes(d.adminRole) ? d.adminRole : (targetU.adminRole || "super");
          if (d.id === user.id && adminRole !== (user.adminRole || "super")) return NextResponse.json({ error: "不能修改自己的角色" }, { status: 400 });
          await db.user.update({ where: { id: d.id }, data: { name: String(d.name || targetU.name), adminRole, permissionsJson: perms } });
          await logOp(user, "admin.adminUser.save", targetU.email);
          return NextResponse.json({ ok: true });
        }
        const email = String(d.email || "").trim().toLowerCase();
        const name = String(d.name || "").trim();
        if (!name) return NextResponse.json({ error: "Informe o nome / 请填写员工姓名" }, { status: 400 });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          return NextResponse.json({ error: "E-mail inválido / 员工邮箱格式不对" }, { status: 400 });
        if (await db.user.findUnique({ where: { email } }))
          return NextResponse.json({ error: "E-mail já cadastrado / 该邮箱已注册" }, { status: 400 });
        const adminRole = ["super", "operator", "support", "marketing", "finance"].includes(d.adminRole) ? d.adminRole : "operator";
        const created = await db.user.create({ data: { email, name, role: "admin", adminRole,
          permissionsJson: perms, passwordHash: unusablePasswordHash(), mustChangePassword: false,
          staffActivationPending: true } });
        await logOp(user, "admin.adminUser.save", email);
        const activation = await issueStaffActivation(user, created);
        return NextResponse.json({ ok: true, user: { id: created.id, email, name, adminRole }, ...activation,
          message: `员工账号已创建。把激活链接通过安全渠道发给 ${name}，本人打开链接自己设置密码（链接一次性、48 小时有效，只显示这一次）。` }); }
      case "adminUser.activationLink": { // 重发激活链接 / 存量员工强制重置：旧密码与旧会话立即失效
        if (user.adminRole && user.adminRole !== "super") return NextResponse.json({ error: "只有超级管理员能发员工激活链接" }, { status: 403 });
        if (b.id === user.id) return NextResponse.json({ error: "不能对自己发激活链接，请在账号安全里改密码" }, { status: 400 });
        const targetU = await db.user.findUnique({ where: { id: String(b.id || "") } });
        if (!targetU || targetU.role !== "admin") return NextResponse.json({ error: "员工账号不存在" }, { status: 404 });
        const forcedReset = !targetU.staffActivationPending;
        await db.$transaction([
          db.user.update({ where: { id: targetU.id }, data: { passwordHash: unusablePasswordHash(),
            staffActivationPending: true, mustChangePassword: false, tokenVersion: { increment: 1 } } }),
          db.authToken.updateMany({ where: { userId: targetU.id, purpose: "reset_password", usedAt: null }, data: { usedAt: new Date() } }),
        ]);
        const activation = await issueStaffActivation(user, targetU, forcedReset);
        return NextResponse.json({ ok: true, ...activation,
          message: forcedReset
            ? `已强制重置 ${targetU.email}：旧密码和已登录会话立即失效。把新激活链接发给本人设置新密码（一次性、48 小时有效，只显示这一次）。`
            : `已重发激活链接给 ${targetU.email}（旧链接失效；新链接一次性、48 小时有效，只显示这一次）。` }); }
      case "adminUser.delete": {
        if (user.adminRole && user.adminRole !== "super")
          return NextResponse.json({ error: "只有超级管理员能删除员工账号" }, { status: 403 });
        if (b.id === user.id) return NextResponse.json({ error: "不能删除自己的账号" }, { status: 400 });
        const targetU = await db.user.findUnique({ where: { id: b.id } });
        if (!targetU || targetU.role !== "admin") return NextResponse.json({ error: "员工账号不存在" }, { status: 404 });
        if (!targetU.adminRole || targetU.adminRole === "super")
          return NextResponse.json({ error: "不能删除超级管理员账号" }, { status: 400 });
        await db.user.delete({ where: { id: b.id } });
        await logOp(user, "admin.adminUser.delete", targetU.email);
        break; }

      case "variant.generate": { // 多规格：按维度生成 SKU 组合表（已有组合保留价格库存，消失的停用）
        const d = b.data; const product = await db.product.findUnique({ where: { id: d.productId } });
        if (!product) return NextResponse.json({ error: "Produto não encontrado" }, { status: 404 });
        // 只有第一个规格维度保留实物图，规格2及以后只文字
        const dims = (d.dims || []).filter((x: any) => x.namePt && x.values?.length)
          .map((x: any, di: number) => di === 0 ? x : { ...x, values: x.values.map((v: any) => { const { image, ...rest } = v; return rest; }) });
        const combos = specCombos(dims);
        await db.product.update({ where: { id: product.id }, data: { specDimsJson: JSON.stringify(dims) } });
        const keys: string[] = []; let created = 0;
        for (let i = 0; i < combos.length; i++) {
          const opts = combos[i]; const key = optionsKey(opts); keys.push(key);
          const exists = await db.productVariant.findUnique({ where: { productId_optionsKey: { productId: product.id, optionsKey: key } } });
          if (exists) { await db.productVariant.update({ where: { id: exists.id }, data: { active: true, sort: i } }); continue; }
          let sku = skuFromOptions(d.skuPrefix || product.slug, opts, i);
          if (await db.productVariant.findUnique({ where: { skuCode: sku } })) sku = `${sku}-${i + 1}`;
          const v = await db.productVariant.create({ data: { productId: product.id, skuCode: sku, optionsJson: JSON.stringify(opts), optionsKey: key,
            namePt: variantName(opts, false), nameZh: variantName(opts, true),
            price: parseFloat(d.price || product.price), agentPrice: parseFloat(d.agentPrice || product.agentPrice),
            stock: parseInt(d.stock || 0), lowStockAt: parseInt(d.lowStockAt || 10), sort: i, imageUrl: opts.find((o: any) => o.image)?.image || product.imageUrl } });
          if (v.stock) await db.stockMovement.create({ data: { productId: product.id, variantId: v.id, delta: v.stock, balanceAfter: v.stock, reason: "init", ref: "variant.generate" } });
          created++;
        }
        await db.productVariant.updateMany({ where: { productId: product.id, optionsKey: { notIn: keys } }, data: { active: false } });
        const agg = await db.productVariant.aggregate({ where: { productId: product.id, active: true }, _sum: { stock: true } });
        await db.product.update({ where: { id: product.id }, data: { stock: agg._sum.stock || 0 } });
        await logOp(user, "admin.variant.generate", `${product.slug} combos=${combos.length} created=${created}`);
        return NextResponse.json({ ok: true, combos: combos.length, created });
      }
      case "variant.save": { // 单 SKU 改价/条码/封面/预警/启停（库存走 stock.adjust 记流水）
        const d = b.data; const v = await db.productVariant.findUnique({ where: { id: d.id } });
        if (!v) return NextResponse.json({ error: "SKU não encontrado" }, { status: 404 });
        await db.productVariant.update({ where: { id: d.id }, data: {
          skuCode: d.skuCode ? String(d.skuCode).toUpperCase().slice(0, 40) : undefined,
          price: d.price !== undefined ? parseFloat(d.price) : undefined,
          agentPrice: d.agentPrice !== undefined ? parseFloat(d.agentPrice) : undefined,
          agentPriceSilver: d.agentPriceSilver ? parseFloat(d.agentPriceSilver) : d.agentPriceSilver === "" ? null : undefined,
          agentPriceGold: d.agentPriceGold ? parseFloat(d.agentPriceGold) : d.agentPriceGold === "" ? null : undefined,
          minSellPrice: d.minSellPrice ? parseFloat(d.minSellPrice) : d.minSellPrice === "" ? null : undefined,
          barcode: d.barcode ?? undefined, imageUrl: d.imageUrl || undefined,
          lowStockAt: d.lowStockAt !== undefined ? parseInt(d.lowStockAt || 10) : undefined,
          weightGrams: d.weightGrams ? parseInt(d.weightGrams) : undefined,
          active: d.active !== undefined ? !!d.active : undefined } });
        await logOp(user, "admin.variant.save", v.skuCode); break; }
      case "stock.adjust": { // 库存增减（记流水，防负数）
        const delta = parseInt(b.delta || 0);
        if (!delta) return NextResponse.json({ error: "Informe a quantidade / 请填写增减数量" }, { status: 400 });
        const m = await adjustStock({ productId: b.productId, variantId: b.variantId || null, delta, reason: "manual", ref: b.note || "" });
        await logOp(user, "admin.stock.adjust", `${b.variantId || b.productId} ${delta > 0 ? "+" : ""}${delta}`);
        return NextResponse.json({ ok: true, balanceAfter: m?.balanceAfter });
      }
      case "return.review": { // 退货状态流转：审核/收到/质检/退款（质检通过才回补，退款冲佣金并通知代理）
        if (b.status === "refunded") { const deniedR = await requireAction("action:refund"); if (deniedR) return deniedR; }
        const r = await db.returnRequest.findUnique({ where: { id: b.id }, include: { order: true } });
        if (!r) return NextResponse.json({ error: "Devolução não encontrada" }, { status: 404 });
        const next = b.status;
        // 仅退款：审核通过后可直接退款（跳过寄回/质检）；退货退款走完整流程
        const allowed: Record<string, string[]> = r.returnType === "refund_only"
          ? { requested: ["approved", "refunded", "rejected"], approved: ["refunded", "rejected"],
              // 旧数据：仅退款误入寄回状态时仍可直接退款/驳回，不卡单
              returning: ["refunded", "rejected"], received: ["refunded", "rejected"],
              qc_passed: ["refunded", "rejected"], qc_failed: ["refunded", "rejected"] }
          : { requested: ["approved", "rejected"], approved: ["returning", "received"], returning: ["received"], received: ["qc_passed", "qc_failed"], qc_passed: ["refunded"], qc_failed: ["refunded", "rejected"] };
        // 退款拆分：退款总额按支付来源比例拆——original 时 MP 只退实付部分、钱包部分回钱包、
        // 礼品卡部分回礼品卡；wallet 时除礼品卡部分外全进钱包。防把钱包/礼品卡钱经 MP 现金退走。
        const totalPaid = sumMoney([r.order.total, r.order.walletUsed, r.order.giftCardUsed]);
        const share = (part: number) => totalPaid > 0 ? mulRate(r.refundAmount, part / totalPaid) : 0;
        let giftAmt = Math.min(r.order.giftCardUsed, share(r.order.giftCardUsed));
        let walletAmt = r.refundMethod === "wallet" ? subMoney(r.refundAmount, giftAmt)
          : Math.min(r.order.walletUsed, share(r.order.walletUsed));
        let mpAmt = r.refundMethod === "wallet" ? 0 : subMoney(subMoney(r.refundAmount, giftAmt), walletAmt);
        if (mpAmt < 0) { walletAmt = sumMoney([walletAmt, mpAmt]); mpAmt = 0; }
        const splitInfo = { mpAmount: mpAmt, walletAmount: walletAmt, giftCardAmount: giftAmt };
        // 已标记退款的单再次点确认：只补齐未完成的拆分退款（MP 幂等键+钱包/礼品卡/扣佣按 ref 幂等），不双退
        if (r.status === "refunded" && next === "refunded") {
          let mp: any = null;
          if (mpAmt > 0) {
            mp = await refundPayment(r.order.paymentId || "", mpAmt, r.order.total, `refund-${r.code}`);
            await db.returnRequest.update({ where: { id: r.id }, data: {
              mpRefundId: mp.refundId || r.mpRefundId, mpRefundStatus: mp.status || (mp.ok ? "refunded" : "failed") } }).catch(() => {});
            if (mp.ok) await db.order.update({ where: { id: r.orderId }, data: {
              refundId: mp.refundId || r.order.refundId, refundStatus: mp.status || "refunded",
              refundAmount: mp.amount ?? mpAmt, refundedAt: new Date() } }).catch(() => {});
            if (!mp.ok) {
              await logOp(user, "admin.return.refund.failed", `${r.code} mp=R$${mpAmt} pending=${!!mp.pending} status=${mp.status || "-"} err=${String(mp.error || "").slice(0, 200)}`);
              return NextResponse.json({ error: mp.error, pending: !!mp.pending, mpRefund: mp }, { status: mp.pending ? 202 : 502 });
            }
          }
          await restoreOrderWalletGift(r.order, { walletAmount: walletAmt, giftAmount: giftAmt, ref: r.code });
          const ded = await deductCommissionOnRefund(r.orderId, r.refundAmount, r.code);
          if (ded.deducted > 0 && !r.commissionDeducted)
            await db.returnRequest.update({ where: { id: r.id }, data: { commissionDeducted: ded.deducted } }).catch(() => {});
          const refundedSum0 = await db.returnRequest.aggregate({ where: { orderId: r.orderId, status: "refunded" }, _sum: { refundAmount: true } });
          const invoiceCancel0 = await cancelInvoicesForRefund(r.orderId,
            { fullRefund: (refundedSum0._sum.refundAmount || 0) >= totalPaid - 0.01 }).catch(() => null);
          await logOp(user, "admin.return.refund.retry", `${r.code} mp=R$${mpAmt} wallet=R$${walletAmt} gift=R$${giftAmt} invoice=${invoiceCancel0?.status || "-"}`);
          return NextResponse.json({ ok: true, status: next, already: true, mpRefund: mp, refundAmount: r.refundAmount, invoiceCancel: invoiceCancel0,
            ...splitInfo, destinationZh: refundDestinationLabel(r.refundMethod, r.order.paymentMethod, true),
            destinationPt: refundDestinationLabel(r.refundMethod, r.order.paymentMethod, false),
            commissionDeducted: r.commissionDeducted || ded.deducted || 0, commissionDebt: ded.debt || 0 });
        }
        if (!(allowed[r.status] || []).includes(next))
          return NextResponse.json({ error: `Transição inválida: ${r.status} -> ${next} / 状态流转不允许` }, { status: 400 });
        if (next === "rejected" && !String(b.reason || "").trim())
          return NextResponse.json({ error: "Informe o motivo / 驳回必须填写原因" }, { status: 400 });
        const claimAt = new Date();
        const data: any = { status: next,
          ...(next === "approved" && r.returnType !== "refund_only" && !r.reverseCode ? {
            reverseCode: "REV" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2,5).toUpperCase(),
            reverseCarrier: b.reverseCarrier || "correios",
            reverseLabelUrl: `/etiquetas?reverse=${r.code}`,
            exchangeStatus: r.resolution === "exchange" ? "awaiting_return" : r.exchangeStatus } : {}),
          rejectReason: next === "rejected" ? String(b.reason).trim() : r.rejectReason,
          qcNote: b.qcNote ?? r.qcNote, trackingCode: b.trackingCode ?? r.trackingCode,
          // 商家可设退货单为永久发放/不回库（低值品退款不退货），记录原因
          ...(b.noRestock !== undefined ? { noRestock: !!b.noRestock, noRestockReason: b.noRestock ? (b.noRestockReason || "商家设为退款不退货/不回库") : null } : {}),
          ...(next === "refunded" ? { refundedAt: claimAt, fundsFrozen: false, frozenAmount: 0 } : {}),
          ...(next === "rejected" ? { fundsFrozen: false, frozenAmount: 0 } : {}) };
        // 状态抢占先行：并发双击/双人审核只有一笔进入副作用（退款/回库/扣佣），其余直接返回已处理
        const claimed = await db.returnRequest.updateMany({ where: { id: r.id, status: r.status }, data });
        if (!claimed.count)
          return NextResponse.json({ ok: true, already: true, status: next, refundAmount: r.refundAmount,
            message: "Já processado / 该退货单已被处理，请刷新查看最新状态" });
        const noRestock = b.noRestock !== undefined ? !!b.noRestock : r.noRestock;
        let restocked = false;
        if (next === "qc_passed" && !noRestock) { // 质检通过自动入库（不回库模式跳过）；restocked 抢占防重复回库
          const claimStock = await db.returnRequest.updateMany({ where: { id: r.id, restocked: false }, data: { restocked: true } });
          if (claimStock.count) {
            restocked = true;
            for (const it of JSON.parse(r.itemsJson || "[]")) {
              const oi = await db.orderItem.findUnique({ where: { id: it.orderItemId } });
              if (oi) await adjustStock({ productId: oi.productId, variantId: oi.variantId, delta: it.qty, reason: "return_restock", ref: r.code });
            }
          }
        }
        let refundResult: any = null;
        if (next === "refunded") {
          // 原路退款先真实调用 MP 退款 API（只退 MP 实付部分），失败回滚抢占不标记已退款
          if (mpAmt > 0) {
            const mp = await refundPayment(r.order.paymentId || "", mpAmt, r.order.total, `refund-${r.code}`);
            if (!mp.ok) {
              // MP失败/处理中：回滚抢占不标记已退款，记录MP状态供后台核对
              await db.returnRequest.updateMany({ where: { id: r.id, status: "refunded", refundedAt: claimAt },
                data: { status: r.status, refundedAt: r.refundedAt, fundsFrozen: r.fundsFrozen, frozenAmount: r.frozenAmount,
                  mpRefundId: mp.refundId || r.mpRefundId, mpRefundStatus: mp.status || "failed" } }).catch(() => {});
              await logOp(user, "admin.return.refund.failed", `${r.code} mp=R$${mpAmt} pending=${!!mp.pending} status=${mp.status || "-"} err=${String(mp.error || "").slice(0, 200)}`);
              return NextResponse.json({ error: mp.error, pending: !!mp.pending, mpRefund: mp }, { status: mp.pending ? 202 : 502 });
            }
            await db.returnRequest.update({ where: { id: r.id }, data: {
              mpRefundId: mp.refundId || r.mpRefundId, mpRefundStatus: mp.status || "refunded" } }).catch(() => {});
            refundResult = { mp };
          }
          // 钱包/礼品卡部分分别恢复（按退货单号幂等）
          await restoreOrderWalletGift(r.order, { walletAmount: walletAmt, giftAmount: giftAmt, ref: r.code });
          // 退款自动扣佣金（含团队，已提现记负余额追偿）并解冻（按退货单号幂等）
          const ded = await deductCommissionOnRefund(r.orderId, r.refundAmount, r.code);
          refundResult = { ...refundResult, ...ded };
          await db.returnRequest.update({ where: { id: r.id }, data: { commissionDeducted: ded.deducted || 0 } }).catch(() => {});
          const refundedSum = await db.returnRequest.aggregate({ where: { orderId: r.orderId, status: "refunded" }, _sum: { refundAmount: true } });
          const fullRefund = (refundedSum._sum.refundAmount || 0) >= totalPaid - 0.01 && totalPaid > 0;
          if (fullRefund)
            await db.order.updateMany({ where: { id: r.orderId, status: { not: "cancelled" } },
              data: { status: "refunded", paymentStatus: "refunded",
                refundId: refundResult?.mp?.refundId || r.order.refundId,
                refundStatus: refundResult?.mp?.status || (mpAmt > 0 ? "refunded" : "wallet_restored"),
                refundAmount: refundResult?.mp?.amount ?? mpAmt, refundedAt: new Date() } });
          // 退款联动取消发票：全额自动取消（24h内Focus），部分退款提示退货发票，未开票无需取消
          refundResult = { ...refundResult, invoiceCancel: await cancelInvoicesForRefund(r.orderId, { fullRefund }).catch(() => null) };
        }
        if (next === "rejected") await unfreezeOrderFunds(r.orderId, r.code);
        const destPt = refundDestinationLabel(r.refundMethod, r.order.paymentMethod, false);
        const destZh = refundDestinationLabel(r.refundMethod, r.order.paymentMethod, true);
        await notifyAgentBySlug(r.agentSlug, `Devolução ${r.code}: ${next}`, `退货单 ${r.code} 状态更新`,
          `Pedido ${r.order.code} · ${typeLabel(r.returnType, false)} · ${reasonLabel(r.reasonCode, false)} · R$ ${r.refundAmount.toFixed(2)}${next === "refunded" ? ` → ${destPt}` : ""}`,
          `订单 ${r.order.code} · ${typeLabel(r.returnType, true)} · ${reasonLabel(r.reasonCode, true)} · 退款 R$ ${r.refundAmount.toFixed(2)}${next === "refunded" ? ` → ${destZh}` : ""}`);
        await db.notification.create({ data: { audience: "admin",
          titlePt: next === "refunded" ? `Reembolso confirmado ${r.code}` : `Devolução ${r.code}: ${next}`,
          titleZh: next === "refunded" ? `退款已确认 ${r.code}` : `退货单 ${r.code} 状态更新`,
          bodyPt: `Pedido ${r.order.code} · R$ ${r.refundAmount.toFixed(2)}${next === "refunded" ? ` → ${destPt} · comissão deduzida R$ ${(refundResult?.deducted || 0).toFixed(2)}` : ""}`,
          bodyZh: `订单 ${r.order.code} · 退款 R$ ${r.refundAmount.toFixed(2)}${next === "refunded" ? ` → ${destZh} · 扣佣金 R$ ${(refundResult?.deducted || 0).toFixed(2)}` : ""}` } }).catch(() => {});
        notifyCustomer(r.order, next === "refunded" ? "tplRefundDone" : next === "approved" ? "tplReturnApproved"
          : next === "rejected" ? "tplReturnRejected" : "tplReturnUpdate", { amount: String(r.refundAmount) }).catch(() => {});
        await logOp(user, "admin.return.review", `${r.code} ${r.status}->${next}${next === "refunded" ? ` mp=R$${mpAmt} wallet=R$${walletAmt} gift=R$${giftAmt} invoice=${refundResult?.invoiceCancel?.status || "-"}` : ""}`);
        return NextResponse.json({ ok: true, status: next, restocked, mpRefund: refundResult?.mp || null, invoiceCancel: refundResult?.invoiceCancel || null,
          refundAmount: r.refundAmount, ...splitInfo, destinationPt: destPt, destinationZh: destZh,
          commissionDeducted: refundResult?.deducted || 0, commissionDebt: refundResult?.debt || 0 });
      }
      case "return.noRestock": { // 商家单独设置退货单不回库
        const r = await db.returnRequest.update({ where: { id: b.id }, data: {
          noRestock: !!b.noRestock, noRestockReason: b.noRestock ? (b.reason || "商家设为退款不退货/不回库") : null } });
        await logOp(user, "admin.return.noRestock", `${r.code} ${b.noRestock}`);
        return NextResponse.json({ ok: true, noRestock: r.noRestock });
      }
      case "agentMaterial.review": { // 审核代理专属素材
        await db.agentProduct.update({ where: { id: b.id }, data: {
          materialStatus: b.status, materialRejectReason: b.status === "rejected" ? (b.reason || "素材不符合规范") : null } });
        await logOp(user, "admin.agentMaterial.review", `${b.id} ${b.status}`); break; }
      case "bannedWord.save": { // 违规词库维护
        const d = b.data;
        const word = String(d.word || "").trim().toLowerCase();
        if (!word) return NextResponse.json({ error: "Informe a palavra / 请填写违规词" }, { status: 400 });
        const data = { word, category: d.category || "geral", level: d.level === "warn" ? "warn" : "block",
          suggestion: d.suggestion || "", active: d.active !== false && d.active !== "false" };
        const w = d.id ? await db.bannedWord.update({ where: { id: d.id }, data })
          : await db.bannedWord.upsert({ where: { word }, update: data, create: data });
        return NextResponse.json({ ok: true, word: w });
      }
      case "bannedWord.delete": { const dw = await db.bannedWord.delete({ where: { id: b.id } });
        await logOp(user, "admin.bannedWord.delete", dw.word); break; }
      case "dataRequest.review":
        await db.dataRequest.update({ where: { id: b.id }, data: { status: b.status } }); break;
      case "order.tracking.add": { // 手动添加物流轨迹
        const order = await db.order.findUnique({ where: { id: b.id } });
        if (!order) return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
        if (!String(b.titlePt || b.titleZh || "").trim()) return NextResponse.json({ error: "Informe a atualização / 请填写轨迹内容" }, { status: 400 });
        const ev = await db.trackingEvent.create({ data: { orderId: order.id, status: b.status || "in_transit", source: "manual",
          titlePt: b.titlePt || b.titleZh, titleZh: b.titleZh || b.titlePt || "", location: b.location || "",
          eventAt: b.eventAt ? new Date(b.eventAt) : new Date() } });
        if (ev.status === "delivered" && order.status === "shipped") {
          const deliveredAt = new Date();
          await db.order.update({ where: { id: order.id }, data: { status: "delivered", deliveredAt } });
          await scheduleCommissionAvailability(order.id, deliveredAt);
          notifyCustomer(order, "tplOrderDelivered").catch(() => {});
        }
        return NextResponse.json({ ok: true, event: ev });
      }
      case "order.tracking.sync": { // Correios API 同步轨迹（无密钥返回演示模式说明）
        const r = await syncTracking(b.id);
        return NextResponse.json(r, { status: r.ok ? 200 : 400 });
      }
      case "payment.save": { // 支付配置：密钥只写不回显，空值=不修改，填 CLEAR=清除
        const keys = ["mpEnabled", "mpMode", "mpAccessTokenTest", "mpPublicKeyTest", "mpAccessTokenLive", "mpPublicKeyLive",
          "mpWebhookSecret", "mpPixEnabled", "mpCardEnabled", "mpBoletoEnabled"];
        for (const key of keys) {
          const v = b.data?.[key];
          if (v === undefined || v === "") continue;
          const value = v === "CLEAR" ? "" : String(v);
          await saveSetting(key, value);
        }
        await logOp(user, "admin.payment.save", `mode=${b.data?.mpMode || ""}`);
        break;
      }
      case "payment.test": { // 测试连接：用当前模式密钥调 Mercado Pago 验证并回填收款账户信息
        const { paymentConfig } = await import("@/lib/payment");
        const cfg = await paymentConfig();
        if (!cfg.hasToken) return NextResponse.json({ ok: true, bound: false, demo: true,
          message: "未绑定真实收款：还没填密钥，当前演示模式。按页面步骤填测试密钥后再测试连接。" });
        try {
          const res = await fetch("https://api.mercadopago.com/users/me", { headers: { Authorization: `Bearer ${cfg.accessToken}` } });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) return NextResponse.json({ ok: false, bound: true, error: `Mercado Pago 返回 ${res.status}：密钥无效或模式不匹配（测试密钥须选测试模式）` }, { status: 400 });
          const account = { mpAccountId: String(d.id || ""), mpAccountName: d.nickname || d.first_name || "",
            mpAccountEmail: d.email || "", mpAccountSite: d.site_id || "" };
          for (const [key, value] of Object.entries(account))
            await saveSetting(key, value);
          await logOp(user, "admin.payment.test", `${cfg.mode} ${account.mpAccountEmail}`);
          return NextResponse.json({ ok: true, bound: true, mode: cfg.mode, account,
            message: cfg.mode === "live" ? "连接成功：正式收款中" : "连接成功：已绑定（测试模式），切正式密钥+正式模式后真实收款" });
        } catch (e: any) { return NextResponse.json({ ok: false, error: `连接失败：${e.message}` }, { status: 502 }); }
      }
      case "logistics.save": { // Correios 对接配置：密钥只写不回显
        const keys = ["correiosEnabled", "correiosUser", "correiosPassword", "correiosContract", "correiosCard", ...ALL_CARRIER_KEYS];
        for (const key of keys) {
          const v = b.data?.[key];
          if (v === undefined || v === "") continue;
          const value = v === "CLEAR" ? "" : String(v);
          await saveSetting(key, value);
        }
        await logOp(user, "admin.logistics.save", "");
        break;
      }
      case "order.latePayment.resolve": { // 迟到付款真退款（调 MP 成功才标记，不恢复订单；旧版只标记假成功）
        const deniedR = await requireAction("action:refund"); if (deniedR) return deniedR;
        const o = await db.order.findUnique({ where: { id: b.id } });
        if (!o || o.latePaymentStatus !== "refund_pending") return NextResponse.json({ error: "Sem pagamento tardio pendente / 无待处理迟到付款" }, { status: 400 });
        const amt = o.latePaymentAmount || o.total;
        const mp = await refundPayment(o.latePaymentId || o.paymentId || "", amt, amt, `refund-late-${o.code}`);
        if (!mp.ok) {
          await logOp(user, "admin.order.latePayment.refund.failed", `${o.code} R$${amt} pending=${!!mp.pending} err=${String(mp.error || "").slice(0, 200)}`);
          return NextResponse.json({ error: mp.error, pending: !!mp.pending, mpRefund: mp }, { status: mp.pending ? 202 : 502 });
        }
        await db.order.update({ where: { id: b.id }, data: { latePaymentStatus: "refunded_manual",
          refundId: mp.refundId || o.refundId, refundStatus: mp.status || "refunded",
          refundAmount: mp.amount ?? amt, refundedAt: new Date() } });
        await logOp(user, "admin.order.latePayment.refunded", `${o.code} ${o.latePaymentId} R$${amt} refundId=${mp.refundId || "-"} status=${mp.status || "-"}`);
        return NextResponse.json({ ok: true, mpRefund: mp }); }
      case "agent.pixKey.review": { // Pix 收款键变更审核
        const target = await db.agentProfile.findUnique({ where: { id: b.id } });
        if (!target?.pendingPixKey) return NextResponse.json({ error: "Sem chave Pix pendente / 无待审核 Pix 键" }, { status: 400 });
        if (b.status === "approved")
          await db.agentProfile.update({ where: { id: b.id }, data: { pixKey: target.pendingPixKey, pixKeyBlindIndex: (target as any).pendingPixKeyBlindIndex || null, pendingPixKey: null, pendingPixKeyBlindIndex: null, pixKeyStatus: "approved", pixKeyRejectReason: null } });
        else if (b.status === "rejected")
          await db.agentProfile.update({ where: { id: b.id }, data: { pendingPixKey: null, pendingPixKeyBlindIndex: null, pixKeyStatus: "rejected", pixKeyRejectReason: b.reason || "商家驳回" } });
        else return NextResponse.json({ error: "Status inválido" }, { status: 400 });
        await logOp(user, "admin.agent.pixKey.review", `${target.slug} -> ${b.status}`); break; }
      // ===== 批量操作 =====
      case "order.bulkConfirmPaid": { // 批量确认收款（仅待付款单）
        const deniedB = await requireAction("action:bulkConfirmPaid"); if (deniedB) return deniedB;
        let done = 0; const failed: any[] = [];
        for (const id of b.ids || []) {
          const o = await db.order.findUnique({ where: { id } });
          if (!o || o.status !== "created") { failed.push({ id, code: o?.code, error: "não está aguardando pagamento" }); continue; }
          const claimedPaid = await db.order.updateMany({ where: { id, status: "created" }, data: { status: "paid", paymentStatus: "paid", stockReserved: false, reservedUntil: null } });
          if (!claimedPaid.count) { failed.push({ id, code: o.code, error: "status já alterado" }); continue; }
          done++;
        }
        await logOp(user, "admin.order.bulkConfirmPaid", `${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "order.bulkInvoice": { // 流水线①批量开票：开票成功自动进「已开票」阶段
        let done = 0; const failed: any[] = []; const skip = await shipSkipInvoice();
        for (const id of b.ids || []) {
          const o = await orderWithInvoices(id);
          if (!o) { failed.push({ id, error: "pedido não encontrado" }); continue; }
          const guardErr = pipelineGuard("invoice", o, skip);
          if (guardErr) { failed.push({ id, code: o.code, error: guardErr }); continue; }
          try { await issueInvoice(id); done++; }
          catch (e: any) { failed.push({ id, code: o.code, error: e.message }); }
        }
        await logOp(user, "admin.order.bulkInvoice", `${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "order.bulkPrintLabel": { // 流水线②批量打印面单（100x150mm）：校验已开票，标记打单时间后进「待发货」
        const skip = await shipSkipInvoice();
        const printable: string[] = []; const failed: any[] = [];
        for (const id of b.ids || []) {
          const o = await orderWithInvoices(id);
          if (!o) { failed.push({ id, error: "pedido não encontrado" }); continue; }
          const guardErr = pipelineGuard("printLabel", o, skip);
          if (guardErr) { failed.push({ id, code: o.code, error: guardErr }); continue; }
          printable.push(id);
        }
        if (printable.length)
          await db.order.updateMany({ where: { id: { in: printable } }, data: { labelPrintedAt: new Date() } });
        await logOp(user, "admin.order.bulkPrintLabel", `${printable.length} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done: printable.length, ids: printable, failed,
          labelUrl: printable.length ? `/etiquetas?ids=${printable.join(",")}` : null }); }
      case "order.pipeline.skipInvoice": { // 跳过开票开关：开启后已付款订单可直接打单发货
        const value = b.enabled ? "1" : "0";
        await saveSetting("shipSkipInvoice", value);
        await logOp(user, "admin.order.pipeline.skipInvoice", value);
        return NextResponse.json({ ok: true, shipSkipInvoice: !!b.enabled }); }
      case "order.bulkShip": { // 流水线③批量发货：统一物流商 + 逐单单号（须已开票并打单，不能跳步）
        const carrier = b.carrier || "correios";
        const items: any[] = b.items || [];
        const skip = await shipSkipInvoice();
        const seen = new Set<string>(); let done = 0; const failed: any[] = [];
        const existing = await db.order.findMany({ where: { trackingCode: { not: null } }, select: { id: true, code: true, trackingCode: true } });
        for (const it of items) {
          const found = it.id ? await db.order.findUnique({ where: { id: it.id }, select: { id: true } })
            : await db.order.findUnique({ where: { code: String(it.code || "").toUpperCase() }, select: { id: true } });
          const o = found ? await orderWithInvoices(found.id) : null;
          const trackingCode = String(it.trackingCode || "").trim();
          if (!o) { failed.push({ code: it.code, error: "pedido não encontrado" }); continue; }
          if (!trackingCode) { failed.push({ code: o.code, error: "sem rastreio" }); continue; }
          const guardErr = pipelineGuard("ship", o, skip);
          if (guardErr) { failed.push({ code: o.code, error: guardErr }); continue; }
          const norm = trackingCode.replace(/\s/g, "").toUpperCase();
          if (seen.has(norm) || existing.some(e => e.id !== o.id && (e.trackingCode || "").replace(/\s/g, "").toUpperCase() === norm)) {
            failed.push({ code: o.code, error: "rastreio duplicado" }); continue; }
          seen.add(norm);
          const order = await db.order.update({ where: { id: o.id }, data: { status: "shipped", carrier, trackingCode,
            trackingUrl: await resolveTrackingUrl(carrier, trackingCode), shippedAt: o.shippedAt || new Date(),
            paymentStatus: "paid", stockReserved: false, reservedUntil: null } });
          const addr = JSON.parse(o.addressJson || "{}");
          if (carrier === "correios" && await correiosConfigured()) syncTracking(order.id).catch(() => {});
          else await addDemoTracking(order.id, addr.city ? `${addr.city}/${addr.uf || ""}` : "", carrier).catch(() => {});
          notifyCustomer(order, "tplOrderShipped").catch(() => {});
          done++;
        }
        await logOp(user, "admin.order.bulkShip", `${carrier} ${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "order.bulkCancel": { // 批量取消（仅未付款单，释放预留）
        const deniedB = await requireAction("action:bulkCancel"); if (deniedB) return deniedB;
        let done = 0; const failed: any[] = [];
        for (const id of b.ids || []) {
          const o = await db.order.findUnique({ where: { id } });
          if (!o || o.status !== "created") { failed.push({ id, code: o?.code, error: "só cancela aguardando pagamento" }); continue; }
          const claimedCancel = await db.order.updateMany({ where: { id, status: "created" }, data: { status: "cancelled", paymentStatus: "cancelled" } });
          if (!claimedCancel.count) { failed.push({ id, code: o.code, error: "status já alterado" }); continue; }
          await releaseReservation(id, "cancel").catch(() => {}); // 释放库存并恢复钱包/礼品卡抵扣
          await db.commission.updateMany({ where: { orderId: id, status: { in: ["pending", "available", "frozen"] } }, data: { status: "reversed", frozenFrom: null } });
          done++;
        }
        await logOp(user, "admin.order.bulkCancel", `${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "order.delete": { // 软删除进回收站（仅超管；已付款/已开票/佣金已提现拦截，见 lib/orderDelete）
        const r = await softDeleteOrder(user, String(b.id || ""), String(b.reason || ""));
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, code: r.code, message: `订单 ${r.code} 已移入回收站，可在「回收站」恢复` }); }
      case "order.bulkDelete": { // 批量软删除（动作权限 + 仅超管硬规则，逐单校验财务拦截原因）
        const deniedB = await requireAction("action:bulkDelete"); if (deniedB) return deniedB;
        const ids: string[] = ([...new Set((Array.isArray(b.ids) ? b.ids : []).map((x: any) => String(x)).filter((x: string) => !!x))] as string[]).slice(0, 200);
        if (!ids.length) return NextResponse.json({ error: "未勾选订单" }, { status: 400 });
        let done = 0; const failed: any[] = [];
        for (const id of ids) {
          const r = await softDeleteOrder(user, id, String(b.reason || ""));
          if (r.ok) done++; else failed.push({ id, error: r.error });
        }
        await logOp(user, "admin.order.bulkDelete", `${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "order.restore": { // 回收站恢复（仅超管）
        const r = await restoreDeletedOrder(user, String(b.id || ""));
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, code: r.code, message: `订单 ${r.code} 已恢复` }); }
      case "product.bulkActive": { // 产品批量上下架
        const r = await db.product.updateMany({ where: { id: { in: b.ids || [] } }, data: { active: !!b.active } });
        await logOp(user, "admin.product.bulkActive", `${r.count} -> ${!!b.active}`);
        return NextResponse.json({ ok: true, done: r.count }); }
      case "product.bulkDelete": { // 产品批量删除：有订单只下架，无订单级联删除
        const deniedB = await requireAction("action:bulkDelete"); if (deniedB) return deniedB;
        const ids = ([...new Set((b.ids || []).map((x: any) => String(x)).filter(Boolean))] as string[]).slice(0, 500);
        let deleted = 0, deactivated = 0; const failed: any[] = [];
        for (const id of ids) {
          try {
            const p = await db.product.findUnique({ where: { id }, select: { id: true, nameZh: true } });
            if (!p) { failed.push({ id, error: "não encontrado" }); continue; }
            const orders = await db.orderItem.count({ where: { productId: id } });
            if (orders) { await db.product.update({ where: { id }, data: { active: false, status: "inactive" } }); deactivated++; continue; }
            await db.$transaction([
              db.stockMovement.deleteMany({ where: { productId: id } }),
              db.agentVariantPrice.deleteMany({ where: { variant: { productId: id } } }),
              db.productVariant.deleteMany({ where: { productId: id } }),
              db.agentProduct.deleteMany({ where: { productId: id } }),
              db.review.deleteMany({ where: { productId: id } }),
              db.product.delete({ where: { id } })]);
            deleted++;
          } catch (e: any) { failed.push({ id, error: e.message }); }
        }
        await logOp(user, "admin.product.bulkDelete", `${deleted} deleted, ${deactivated} deactivated, ${failed.length} fail`);
        return NextResponse.json({ ok: true, done: deleted + deactivated, deleted, deactivated, failed }); }
      case "stock.bulkAdjust": { // 库存批量调增减（逐行记流水，失败逐行报告）
        let done = 0; const failed: any[] = [];
        for (const it of b.items || []) {
          try { await adjustStock({ productId: it.productId, variantId: it.variantId || null, delta: parseInt(it.delta || 0), reason: "manual", ref: b.note || "bulk" }); done++; }
          catch (e: any) { failed.push({ productId: it.productId, variantId: it.variantId, error: e.message }); }
        }
        await logOp(user, "admin.stock.bulkAdjust", `${done} ok ${failed.length} fail`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "agent.bulkReview": { // 代理批量审核（开通须实名已通过，逐个报告）
        let done = 0; const failed: any[] = [];
        for (const id of b.ids || []) {
          const a = await db.agentProfile.findUnique({ where: { id } });
          if (!a) { failed.push({ id, error: "não encontrado" }); continue; }
          if (b.status === "approved" && a.identityStatus !== "approved") { failed.push({ id, slug: a.slug, error: "identidade não aprovada" }); continue; }
          await db.agentProfile.update({ where: { id }, data: { status: b.status, ...(b.status === "approved" && !a.subdomain ? { subdomain: a.slug } : {}) } });
          if (b.status === "approved" && a.status !== "approved") // 批量开通同样首次登录强制改密
            await db.user.update({ where: { id: a.userId }, data: { mustChangePassword: true } });
          done++;
        }
        await logOp(user, "admin.agent.bulkReview", `${done} -> ${b.status}`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "agent.bulkIdentityReview": { // 实名批量审核
        let done = 0; const failed: any[] = [];
        for (const id of b.ids || []) {
          const a = await db.agentProfile.findUnique({ where: { id } });
          if (!a || a.identityStatus !== "pending") { failed.push({ id, slug: a?.slug, error: "não está pendente" }); continue; }
          await db.agentProfile.update({ where: { id }, data: { identityStatus: b.status, identityReviewedAt: new Date(),
            identityRejectReason: b.status === "rejected" ? (b.reason || "商家驳回") : null,
            ...(b.status === "rejected" ? { status: "pending" } : {}) } }); done++;
        }
        await logOp(user, "admin.agent.bulkIdentityReview", `${done} -> ${b.status}`);
        return NextResponse.json({ ok: true, done, failed }); }
      case "festival.create": { // 节日大促一键创建：活动+券+首页横幅+推广文案（默认待启用，商家改折扣后启用）
        const t = festivalByKey(b.key);
        if (!t) return NextResponse.json({ error: "Festival inválido / 节日模板不存在" }, { status: 400 });
        const year = parseInt(b.year || new Date().getFullYear());
        const { day, start, end } = festivalPeriod(t, year);
        const festivalKey = `${t.key}-${year}`;
        const discount = b.discount !== undefined && b.discount !== "" ? parseFloat(b.discount) : t.discount;
        if (t.play === "flash" && !(discount > 0 && discount <= 0.9))
          return NextResponse.json({ error: "Desconto flash deve ser entre 0 e 0.9 / 秒杀折扣率须在 (0, 0.9]" }, { status: 400 });
        if (t.play === "full_reduction" && !(discount > 0))
          return NextResponse.json({ error: "Valor do desconto deve ser > 0 / 满减减额须大于0" }, { status: 400 });
        const threshold = b.threshold !== undefined && b.threshold !== "" ? parseFloat(b.threshold) : t.threshold;
        const couponPercent = b.couponPercent !== undefined && b.couponPercent !== "" ? parseFloat(b.couponPercent) : t.couponPercent;
        const promo = await db.promotion.create({ data: { type: t.play, festivalKey,
          titlePt: `${t.emoji} ${t.namePt} ${year}`, titleZh: `${t.emoji} ${t.nameZh} ${year}`,
          threshold, discount, productIdsJson: "[]", startsAt: start, endsAt: end, status: "pending" } });
        const code = `${t.key.replace(/[^a-z0-9]/gi, "").toUpperCase()}${year}`;
        const coupon = await db.coupon.upsert({ where: { code }, update: { value: couponPercent, festivalKey, status: "pending", active: false, startsAt: start, expiresAt: end },
          create: { code, type: "percent", value: couponPercent, festivalKey, status: "pending", active: false, startsAt: start, expiresAt: end } });
        const section = await db.homepageSection.create({ data: { type: "banner", festivalKey,
          titlePt: t.bannerPt, titleZh: t.bannerZh, layout: "banner", visible: false, sort: 1 } });
        const material = await db.material.create({ data: { titlePt: `${t.namePt} ${year} - divulgação`, titleZh: `${t.nameZh} ${year} 推广文案`,
          type: "copy", contentPt: t.copyPt, contentZh: t.copyZh, dailyPick: false } });
        await logOp(user, "admin.festival.create", festivalKey);
        return NextResponse.json({ ok: true, festivalKey, date: day, startsAt: start, endsAt: end,
          promotionId: promo.id, couponCode: coupon.code, sectionId: section.id, materialId: material.id,
          message: "已创建（待启用）：在活动总控通过活动与券、首页装修显示横幅后生效；代理可在其后台同步参加" }); }
      case "festival.enable": { // 一键启用/停用整套节日活动
        const on = !!b.enabled;
        const [p, c, sec] = await Promise.all([
          db.promotion.updateMany({ where: { festivalKey: b.festivalKey, agentId: null }, data: { status: on ? "approved" : "disabled" } }),
          db.coupon.updateMany({ where: { festivalKey: b.festivalKey, agentId: null }, data: { status: on ? "approved" : "disabled", active: on } }),
          db.homepageSection.updateMany({ where: { festivalKey: b.festivalKey }, data: { visible: on } })]);
        await logOp(user, "admin.festival.enable", `${b.festivalKey} ${on}`);
        return NextResponse.json({ ok: true, promotions: p.count, coupons: c.count, sections: sec.count }); }
      case "agent.face.review": { // 人脸人工审核：对照双照后通过/驳回（记录分数）
        const target = await db.agentProfile.findUnique({ where: { id: b.id } });
        if (!target) return NextResponse.json({ error: "Revendedor não encontrado" }, { status: 404 });
        if (b.status === "passed")
          await db.agentProfile.update({ where: { id: b.id }, data: { faceStatus: "passed",
            faceScore: b.score !== undefined && b.score !== "" ? parseFloat(b.score) : target.faceScore,
            livenessResult: b.livenessResult || target.livenessResult || "manual",
            faceProvider: target.faceProvider || "manual", faceCheckedAt: new Date(), faceRejectReason: null } });
        else if (b.status === "failed") {
          if (!String(b.reason || "").trim()) return NextResponse.json({ error: "Informe o motivo / 驳回必须填写原因" }, { status: 400 });
          await db.agentProfile.update({ where: { id: b.id }, data: { faceStatus: "failed", faceRejectReason: String(b.reason).trim(), faceCheckedAt: new Date() } });
        } else return NextResponse.json({ error: "Status inválido" }, { status: 400 });
        if (b.status === "passed" && target.identityStatus === "approved" && target.status !== "approved") {
          await db.agentProfile.update({ where: { id: b.id }, data: { status: "approved", subdomain: target.subdomain || target.slug } });
          await db.user.update({ where: { id: target.userId }, data: { mustChangePassword: true } });
        }
        await db.notification.create({ data: { agentId: target.id, userId: target.userId, audience: "agent", type: "agent_face_review", link: "/agent/identidade",
          titlePt: b.status === "passed" ? "Verificação facial aprovada" : "Verificação facial não aprovada",
          titleZh: b.status === "passed" ? "人脸核验已通过" : "人脸核验未通过",
          bodyPt: b.status === "passed" ? "Se a identidade também estiver aprovada, seu acesso é liberado." : String(b.reason || ""),
          bodyZh: b.status === "passed" ? "实名也通过后代理权限自动开通。" : String(b.reason || "") } }).catch(() => {});
        await logOp(user, "admin.agent.face.review", `${target.slug} -> ${b.status}`); break; }
      case "invoice.issue": { // 手动开票（演示/正式按配置；公司代理可选代理CNPJ开票）
        const order = await db.order.findUnique({ where: { id: b.orderId } });
        if (!order) return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
        let agentCnpj: string | undefined;
        if (b.issuerType === "agent") {
          const agent = order.agentSlug ? await db.agentProfile.findUnique({ where: { slug: order.agentSlug } }) : null;
          if (!agent || agent.documentType !== "cnpj") return NextResponse.json({ error: "代理非公司（CNPJ）不能以代理主体开票，请总部开票" }, { status: 400 });
          agentCnpj = plainSensitive(agent.document, SENSITIVE_CONTEXTS.agentDocument) || undefined;
        }
        const inv = await issueInvoice(b.orderId, { issuerType: b.issuerType, agentCnpj });
        await logOp(user, "admin.invoice.issue", `${order.code} NF-e ${inv.number} demo=${inv.demo}`);
        return NextResponse.json({ ok: true, invoice: inv }); }
      case "invoice.cancel": { // 手动取消/重试取消（已开/取消失败/超窗均可重试，失败留痕不假装成功）
        const inv = await db.invoice.findUnique({ where: { id: b.id }, include: { order: { select: { code: true } } } });
        if (!inv || !["issued", "pending", "cancel_failed", "cancel_overdue"].includes(inv.status))
          return NextResponse.json({ error: "Nota não pode ser cancelada / 发票状态不可取消" }, { status: 400 });
        const r = await cancelOneInvoice(inv, b.reason || "Cancelamento solicitado pelo emitente / 商家取消发票",
          { force: true, orderCode: inv.order?.code });
        await logOp(user, "admin.invoice.cancel", `${inv.order?.code || ""} NF-e ${inv.number || inv.id} -> ${r.status}`);
        if (r.status !== "cancelled")
          return NextResponse.json({ ok: false, error: r.message, invoiceCancel: r }, { status: 502 });
        return NextResponse.json({ ok: true, invoiceCancel: r }); }
      case "invoice.correct": { // 更正（CC-e 说明留档）
        if (!String(b.note || "").trim()) return NextResponse.json({ error: "Informe a correção / 请填写更正说明" }, { status: 400 });
        const inv = await db.invoice.update({ where: { id: b.id }, data: { status: "corrected", correctionNote: String(b.note).trim() } });
        await logOp(user, "admin.invoice.correct", inv.number || inv.id); break; }
      case "nfe.save": { // NF-e 配置：证书只记是否已配置，密钥/证书文件不回显
        const keys = ["focusNfeToken", "focusNfeTokenHomologation", "nfeCnpj", "nfeIe", "nfeEnv", "nfeAutoIssue", "nfeCertConfigured", "nfeCsosn", "nfeCfopInState", "nfeCfopOutState",
          "faceProvider", "faceEndpoint", "faceApiKey", "faceThreshold"];
        for (const key of keys) { const v = b.data?.[key]; if (v === undefined || v === "") continue;
          const value = v === "CLEAR" ? "" : String(v);
          await saveSetting(key, value); }
        await logOp(user, "admin.nfe.save", ""); break; }
      case "return.exchange.ship": { // 换货：质检后发新货，生成换货订单（0元）并扣库存
        const r = await db.returnRequest.findUnique({ where: { id: b.id }, include: { order: { include: { items: true } } } });
        if (!r || r.resolution !== "exchange") return NextResponse.json({ error: "Não é troca / 非换货单" }, { status: 400 });
        if (r.exchangeOrderCode) return NextResponse.json({ ok: true, already: true, exchangeOrderCode: r.exchangeOrderCode }); // 已换货重复点击幂等（状态已转 refunded 也认）
        if (!["qc_passed", "received"].includes(r.status)) return NextResponse.json({ error: "Aguardando QC / 需先收到并质检" }, { status: 400 });
        const claimedEx = await db.returnRequest.updateMany({ where: { id: r.id, status: r.status, exchangeOrderCode: null },
          data: { exchangeStatus: "reshipped" } });
        if (!claimedEx.count) return NextResponse.json({ error: "Troca já processada / 换货已处理，请刷新" }, { status: 409 });
        const items = JSON.parse(r.itemsJson || "[]");
        const code = "TR" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2,5).toUpperCase();
        // 换货失败回滚（A2）：扣库存/建换货单任一步失败，已扣库存回补、抢占状态恢复，
        // 退货单保持可重试，绝不卡在 reshipped 无换货单的中间态。
        const deductedEx: any[] = [];
        let ex: any;
        try {
          for (const it of items) { const oi = r.order.items.find((o:any)=>o.id===it.orderItemId);
            if (oi) { await adjStock2({ productId: oi.productId, variantId: oi.variantId, delta: -it.qty, reason: "exchange_ship", ref: code });
              deductedEx.push({ oi, qty: it.qty }); } }
          ex = await db.order.create({ data: { code, userId: r.order.userId, agentSlug: r.order.agentSlug,
          customerName: r.order.customerName, customerEmail: r.order.customerEmail, customerPhone: r.order.customerPhone,
          document: r.order.document, documentBlindIndex: (r.order as any).documentBlindIndex || null, addressJson: r.order.addressJson, subtotal: 0, freight: 0, discount: 0, total: 0,
          paymentMethod: "exchange", paymentStatus: "paid", status: "shipped", shippedAt: new Date(),
          carrier: b.carrier || "correios", trackingCode: b.trackingCode || null,
          items: { create: items.map((it:any)=>{ const oi=r.order.items.find((o:any)=>o.id===it.orderItemId);
            return { productId: oi.productId, name: oi.name, color: oi.color, size: oi.size, variantId: oi.variantId,
              variantName: oi.variantName, skuCode: oi.skuCode, qty: it.qty, unitPrice: 0 }; }) } } });
        } catch (e: any) {
          for (const d of deductedEx)
            await adjStock2({ productId: d.oi.productId, variantId: d.oi.variantId, delta: d.qty, reason: "exchange_rollback", ref: r.code }).catch(() => {});
          await db.returnRequest.updateMany({ where: { id: r.id, exchangeOrderCode: null },
            data: { exchangeStatus: r.exchangeStatus || "awaiting_return" } }).catch(() => {});
          const soldOutEx = /Esgotado|售罄|insuficiente/i.test(e?.message || "");
          return NextResponse.json({ error: soldOutEx
            ? "Estoque insuficiente para a troca; devolução mantida para nova tentativa / 换货库存不足，已回滚，退货单保持可重试，请补货后再发"
            : `Erro na troca (revertido): ${e?.message || e} / 换货失败已回滚，请重试` }, { status: soldOutEx ? 409 : 500 });
        }
        await db.returnRequest.update({ where: { id: r.id }, data: { exchangeOrderCode: code, exchangeStatus: "reshipped", status: "refunded" } });
        await logOp(user, "admin.return.exchange.ship", `${r.code} -> ${code}`);
        return NextResponse.json({ ok: true, exchangeOrderCode: code }); }
      case "risk.penalize": { // 代理处罚：警告/冻结/封禁/解冻
        const agent = await penalizeAgent(b.agentId, b.penalty || b.action2 || "warn", String(b.reason || ""), user.email);
        await logOp(user, "admin.risk.penalize", `${agent.slug} ${b.penalty || b.action2}`);
        return NextResponse.json({ ok: true, penaltyStatus: agent.penaltyStatus }); }
      case "risk.review": {
        await db.riskEvent.update({ where: { id: b.id }, data: { status: b.status || "reviewed" } }); break; }
      case "mail.diagnose": { // 邮件诊断：配置完整性（不回显密钥）+ 最近发送状态/错误中文翻译
        const d = await mailDiagnostics();
        return NextResponse.json({ ok: true, ...d }); }
      case "mail.test": { // 后台测试邮件：用已保存 SMTP 配置真发一封，失败把服务商原始错误透传
        const to = String(b.to || user.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))
          return NextResponse.json({ error: "E-mail inválido / 收件邮箱格式不对" }, { status: 400 });
        const cfg = await mailConfig();
        const r = await sendMail(to, "Teste PEIRUMAN / PEIRUMAN 测试邮件",
          mailTemplate("Teste de e-mail / 测试邮件", `SMTP ${cfg.host || "(未配置)"}:${cfg.port} · 发件 ${cfg.from}。收到这封说明邮件配置正常，找回密码/订单通知都能发。`, "https://peiruman.com.br", "Abrir loja / 打开商城"), "mail_test");
        await logOp(user, "admin.mail.test", `${to} ${cfg.host}:${cfg.port} ok=${r.ok} demo=${!!r.demo} ${(r as any).error || ""}`.slice(0, 300));
        if ((r as any).demo) return NextResponse.json({ ok: false, demo: true, error: "SMTP 未配置，邮件进了演示发件箱，未真发。先填 SMTP 服务器/账号/密码并保存" }, { status: 400 });
        if (!r.ok) return NextResponse.json({ ok: false, error: `发送失败：${explainMailError(String((r as any).error || ""))} 原始错误：${(r as any).error}（服务器 ${cfg.host}:${cfg.port}，发件 ${cfg.from}）` }, { status: 502 });
        return NextResponse.json({ ok: true, message: `测试邮件已发送到 ${to}，请查收件箱/垃圾箱` }); }
      case "infra.save": { // SMTP/CDN/税务配置（密钥只写不回显）
        const keys = ["smtpHost","smtpPort","smtpUser","smtpPassword","smtpFrom","smtpSecure","cdnBaseUrl","taxRegime","taxRatePercent","simplesBracket"];
        for (const key of keys) { const v = b.data?.[key]; if (v === undefined || v === "") continue;
          const value = v === "CLEAR" ? "" : String(v);
          await saveSetting(key, value); }
        await logOp(user, "admin.infra.save", ""); break; }
      case "realLife.save": { // IN REAL LIFE 实拍墙：新增/编辑（上传图+关联产品），默认待审核
        const d = b.data || {};
        if (!d.imageUrl) return NextResponse.json({ error: "Envie a foto / 请上传实拍图" }, { status: 400 });
        const data = { imageUrl: String(d.imageUrl), productId: d.productId || null,
          author: String(d.author || "").slice(0, 60), captionPt: String(d.captionPt || "").slice(0, 200),
          captionZh: String(d.captionZh || "").slice(0, 200), sort: parseInt(d.sort || 0) || 0,
          status: ["pending", "approved", "hidden"].includes(d.status) ? d.status : "pending" };
        const row = d.id ? await db.realLifePhoto.update({ where: { id: d.id }, data })
          : await db.realLifePhoto.create({ data });
        await logOp(user, "admin.realLife.save", `${row.id} ${row.status}`);
        return NextResponse.json({ ok: true, id: row.id }); }
      case "realLife.review": { // 审核上下架：approved 上首页 / hidden 下架 / pending 待审
        if (!["pending", "approved", "hidden"].includes(b.status)) return NextResponse.json({ error: "Status inválido" }, { status: 400 });
        await db.realLifePhoto.update({ where: { id: b.id }, data: { status: b.status } });
        await logOp(user, "admin.realLife.review", `${b.id} ${b.status}`); break; }
      case "realLife.delete": await db.realLifePhoto.delete({ where: { id: b.id } });
        await logOp(user, "admin.realLife.delete", String(b.id)); break;

      case "abandoned.remind": { const r = await remindAbandonedCart(b.id);
        await logOp(user, "admin.abandoned.remind", b.id); return NextResponse.json(r, { status: r.ok ? 200 : 400 }); }
      case "abandoned.expire": await db.abandonedCart.update({ where: { id: b.id }, data: { status: "expired" } });
        await logOp(user, "admin.abandoned.expire", String(b.id)); break;
      case "draft.create": { const d = await createDraftOrder(b.data || {}, user.email);
        await logOp(user, "admin.draft.create", d.code); return NextResponse.json({ ok: true, draft: d }); }
      case "draft.send": { const r = await sendDraftOrder(b.id);
        await logOp(user, "admin.draft.send", b.id); return NextResponse.json(r, { status: r.ok ? 200 : 400 }); }
      case "draft.cancel": { const dd = await db.draftOrder.updateMany({ where: { id: b.id, status: { in: ["draft", "sent"] } }, data: { status: "cancelled" } });
        await logOp(user, "admin.draft.cancel", `${b.id} done=${dd.count}`); break; }
      case "giftCard.create": { const card = await issueGiftCard(b.data || {}, user.email);
        await logOp(user, "admin.giftCard.create", `GIFT-****-${card.code.slice(-4)} R$${card.initialBalance}`); // 卡号脱敏，不进日志
        return NextResponse.json({ ok: true, card }); }
      case "giftCard.toggle": { const card = await db.giftCard.findUnique({ where: { id: b.id } });
        if (!card) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
        const status = card.status === "active" ? "disabled" : "active";
        await db.giftCard.update({ where: { id: b.id }, data: { status } });
        await logOp(user, "admin.giftCard.toggle", `GIFT-****-${card.code.slice(-4)} ${status}`);
        return NextResponse.json({ ok: true, status }); }
      case "customer.emailUpdate": { // 后台改客户邮箱（注册填错/邮箱不存在时客服修正）
        if (!canManageCustomerEmail(user)) return NextResponse.json({ error: "只有超级管理员/客服能修改客户邮箱" }, { status: 403 });
        const target = await db.user.findUnique({ where: { id: String(b.userId || b.id || "") } });
        if (!target || target.role !== "customer") return NextResponse.json({ error: "客户不存在（只能修改注册买家账号）" }, { status: 404 });
        const email = String(b.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
          return NextResponse.json({ error: "E-mail inválido / 新邮箱格式不对" }, { status: 400 });
        if (isDisposableEmail(email)) return NextResponse.json({ error: "Use um e-mail permanente / 请填常用邮箱，不要用临时邮箱" }, { status: 400 });
        if (email === target.email.toLowerCase()) return NextResponse.json({ error: "新邮箱和现在一样，不用改" }, { status: 400 });
        const taken = await db.user.findUnique({ where: { email }, select: { id: true } });
        if (taken && taken.id !== target.id) return NextResponse.json({ error: "Este e-mail já tem conta / 这个邮箱已被其他账号注册，不能重复绑定" }, { status: 409 });
        const oldEmail = target.email.toLowerCase();
        try {
          await db.$transaction(async (tx) => {
            await tx.user.update({ where: { id: target.id }, data: { email, emailVerifiedAt: null, tokenVersion: { increment: 1 } } });
            await tx.authToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: new Date() } }); // 旧验证/重置链接失效
            // 邮箱为键的客户资产/记录同步迁移，避免改邮箱后钱包余额、标签、提现、通知对不上
            await tx.walletTransaction.updateMany({ where: { email: oldEmail }, data: { email } });
            await tx.customerWithdrawal.updateMany({ where: { userId: target.id }, data: { email } });
            await tx.notification.updateMany({ where: { userId: target.id }, data: { email } });
            const tags = await tx.customerTag.findMany({ where: { email: oldEmail }, select: { tag: true } });
            await tx.customerTag.deleteMany({ where: { email: oldEmail } });
            for (const t of tags) await tx.customerTag.upsert({ where: { email_tag: { email, tag: t.tag } }, update: {}, create: { email, tag: t.tag } });
          });
        } catch (e: any) {
          if (e?.code === "P2002") return NextResponse.json({ error: "Este e-mail já tem conta / 这个邮箱已被其他账号注册，不能重复绑定" }, { status: 409 });
          throw e;
        }
        await logOp(user, "admin.customer.emailUpdate", `${target.id} ${oldEmail} -> ${email}}`);
        const sendAfter = ["verify", "reset"].includes(b.sendAfter) ? b.sendAfter : "none";
        if (sendAfter === "none")
          return NextResponse.json({ ok: true, email, emailVerified: false, message: `✓ 邮箱已改为 ${email}（未验证）` });
        const fresh = { ...target, email };
        const mail = await sendCustomerLink(user, fresh, sendAfter);
        if (!mail.ok) return NextResponse.json({ ok: true, email, emailVerified: false, mailOk: false,
          message: `邮箱已改为 ${email}（未验证），但链接没发出去：${mail.error}` });
        return NextResponse.json({ ok: true, email, emailVerified: false, mailOk: true, message: `✓ 邮箱已改为 ${email}，${mail.message}` });
      }
      case "customer.sendVerify":
      case "customer.sendReset": {
        if (!canManageCustomerEmail(user)) return NextResponse.json({ error: "只有超级管理员/客服能给客户发验证/重置链接" }, { status: 403 });
        const target = await db.user.findUnique({ where: { id: String(b.userId || b.id || "") } });
        if (!target || target.role !== "customer") return NextResponse.json({ error: "客户不存在（只能操作注册买家账号）" }, { status: 404 });
        if (b.action === "customer.sendVerify" && target.emailVerifiedAt)
          return NextResponse.json({ ok: true, already: true, message: `该客户邮箱已验证：${target.email}` });
        const mail = await sendCustomerLink(user, target, b.action === "customer.sendVerify" ? "verify" : "reset");
        return NextResponse.json(mail, { status: mail.ok ? 200 : (mail as any).status || 502 });
      }
      case "customer.tempPassword": { // 后台设临时密码：客户下次登录强制修改（与发重置链接二选一）
        if (!canManageCustomerEmail(user)) return NextResponse.json({ error: "只有超级管理员/客服能帮会员重置密码" }, { status: 403 });
        const target = await db.user.findUnique({ where: { id: String(b.userId || b.id || "") } });
        if (!target || target.role !== "customer") return NextResponse.json({ error: "客户不存在（只能操作注册买家账号）" }, { status: 404 });
        const supplied = String(b.password || "").trim();
        const temp = supplied || `Pm-${crypto.randomBytes(4).toString("hex")}${crypto.randomInt(10, 99)}`;
        const pw = validatePassword(temp);
        if (!pw.ok) return NextResponse.json({ error: pw.error }, { status: 400 });
        await db.$transaction([
          db.user.update({ where: { id: target.id }, data: { passwordHash: hashPassword(temp), mustChangePassword: true, tokenVersion: { increment: 1 } } }),
          db.authToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: new Date() } }),
        ]);
        await logOp(user, "admin.customer.tempPassword", `${target.id} ${target.email} generated=${!supplied}`); // 密码本身不进日志
        return NextResponse.json({ ok: true, tempPassword: temp,
          message: `✓ 临时密码已设置，客户用 ${target.email} 登录后必须先改密码` });
      }
      case "customer.setDisabled": { // 禁用/启用会员：禁用后不能登录/下单，旧会话立即失效
        if (!canManageCustomerEmail(user)) return NextResponse.json({ error: "只有超级管理员/客服能禁用/启用会员" }, { status: 403 });
        const target = await db.user.findUnique({ where: { id: String(b.userId || b.id || "") } });
        if (!target || target.role !== "customer") return NextResponse.json({ error: "客户不存在（只能操作注册买家账号）" }, { status: 404 });
        const disabled = !!b.disabled;
        const reason = String(b.reason || "").trim().slice(0, 200);
        if (disabled && !reason) return NextResponse.json({ error: "禁用会员请填写原因（日志留痕）" }, { status: 400 });
        if (disabled === !!(target as any).disabledAt)
          return NextResponse.json({ ok: true, disabled, message: disabled ? "该会员已经是禁用状态" : "该会员已经是启用状态" });
        await db.$transaction([
          db.user.update({ where: { id: target.id }, data: { disabledAt: disabled ? new Date() : null,
            disabledReason: disabled ? reason : null, tokenVersion: { increment: 1 } } as any }),
          ...(disabled ? [db.authToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: new Date() } })] : []),
        ]);
        await logOp(user, disabled ? "admin.customer.disable" : "admin.customer.enable", `${target.id} ${target.email} ${reason}`);
        return NextResponse.json({ ok: true, disabled, message: disabled ? `✓ 已禁用会员 ${target.email}` : `✓ 已启用会员 ${target.email}` });
      }
      case "customer.orders": { // 查看会员订单（账号订单 + 同邮箱访客单）
        if (!canManageCustomerEmail(user)) return NextResponse.json({ error: "只有超级管理员/客服能查看会员订单" }, { status: 403 });
        const target = await db.user.findUnique({ where: { id: String(b.userId || b.id || "") } });
        if (!target || target.role !== "customer") return NextResponse.json({ error: "客户不存在" }, { status: 404 });
        const orders = await db.order.findMany({
          where: { OR: [{ userId: target.id }, { customerEmail: target.email }] },
          orderBy: { createdAt: "desc" }, take: 50,
          select: { code: true, total: true, status: true, paymentStatus: true, createdAt: true,
            items: { select: { name: true, qty: true }, take: 5 } } });
        await logOp(user, "admin.customer.orders.view", `${target.id} ${target.email} count=${orders.length}`);
        return NextResponse.json({ ok: true, orders });
      }
      case "customerTag.add": { const email = String(b.email || "").trim().toLowerCase(), tag = String(b.tag || "").trim().slice(0, 40);
        if (!email || !tag) return NextResponse.json({ error: "E-mail e tag obrigatórios / 邮箱和标签必填" }, { status: 400 });
        await db.customerTag.upsert({ where: { email_tag: { email, tag } }, update: {}, create: { email, tag } });
        await logOp(user, "admin.customerTag.add", `${email} ${tag}`); break; }
      case "customerTag.remove": await db.customerTag.deleteMany({ where: { email: String(b.email || "").toLowerCase(), tag: String(b.tag || "") } }); break;
      case "segment.save": { const d = b.data || {};
        if (!d.namePt && !d.nameZh) return NextResponse.json({ error: "Nome obrigatório / 分群名必填" }, { status: 400 });
        const data = { namePt: String(d.namePt || d.nameZh), nameZh: String(d.nameZh || d.namePt),
          minSpent: Math.max(0, parseFloat(d.minSpent) || 0), minOrders: Math.max(0, parseInt(d.minOrders) || 0),
          tag: String(d.tag || "").trim().slice(0, 40), lastOrderDays: Math.max(0, parseInt(d.lastOrderDays) || 0),
          active: d.active !== false };
        const seg = d.id ? await db.customerSegment.update({ where: { id: d.id }, data })
          : await db.customerSegment.create({ data });
        await logOp(user, "admin.segment.save", seg.nameZh); return NextResponse.json({ ok: true, segment: seg }); }
      case "segment.delete": { const dseg = await db.customerSegment.delete({ where: { id: b.id } });
        await logOp(user, "admin.segment.delete", dseg.nameZh || dseg.namePt); break; }
      case "automation.save": { await ensureAutomationRules();
        const rule = await db.automationRule.update({ where: { key: String(b.key) },
          data: { enabled: !!b.enabled, threshold: Math.max(0, parseFloat(b.threshold) || 0) } });
        await logOp(user, "admin.automation.save", `${rule.key} ${rule.enabled} ${rule.threshold}`);
        return NextResponse.json({ ok: true, rule }); }
      case "automation.run": { const r = await runAutomations();
        await logOp(user, "admin.automation.run", JSON.stringify(r));
        return NextResponse.json({ ok: true, result: r }); }
      case "demo.cleanup": { // 演示数据清理：仅超级管理员+确认词，只清演示标记，不碰真实数据
        if (user.adminRole && user.adminRole !== "super")
          return NextResponse.json({ error: "只有超级管理员能清理演示数据" }, { status: 403 });
        if (String(b.confirm || "").trim() !== "LIMPAR DEMO")
          return NextResponse.json({ error: "请输入 LIMPAR DEMO 确认" }, { status: 400 });
        const demoSlugs = ["meia-poa-renda","meia-listrada-punho","meia-jacquard-retro","meia-laco-bordado","meia-basica-unissex","vestido-floral","blusa-basica","kit-skincare","batom-matte","organizador-cozinha","fone-bluetooth","bolsa-transversal","garrafa-termica-outdoor","mochila-trilha","lanterna-camping"];
        const orders = await db.order.findMany({ where: { code: { startsWith: "DEMO-" } }, select: { id: true } });
        const orderIds = orders.map(o => o.id);
        const r: Record<string, number> = {};
        if (orderIds.length) {
          r.commissions = (await db.commission.deleteMany({ where: { orderId: { in: orderIds } } })).count;
          r.invoices = (await db.invoice.deleteMany({ where: { orderId: { in: orderIds } } })).count;
          r.tracking = (await db.trackingEvent.deleteMany({ where: { orderId: { in: orderIds } } })).count;
          r.returns = (await db.returnRequest.deleteMany({ where: { orderId: { in: orderIds } } })).count;
          r.orderItems = (await db.orderItem.deleteMany({ where: { orderId: { in: orderIds } } })).count;
          r.orders = (await db.order.deleteMany({ where: { id: { in: orderIds } } })).count;
        }
        r.reviews = (await db.review.deleteMany({ where: { OR: [{ orderCode: { startsWith: "DEMO-" } }, { agentSlug: { in: ["demo", "demo-sub"] } }] } })).count;
        r.clicks = (await db.linkClick.deleteMany({ where: { agentSlug: { in: ["demo", "demo-sub"] } } })).count;
        r.customers = (await db.agentCustomer.deleteMany({ where: { email: { endsWith: "@exemplo.com" } } })).count;
        r.couponsOff = (await db.coupon.updateMany({ where: { code: "LOJA10" }, data: { active: false, status: "disabled" } })).count;
        // 演示代理停用+失效会话（不删账号，留审计）
        const demoProfiles = await db.agentProfile.findMany({ where: { slug: { in: ["demo", "demo-sub"] } }, select: { id: true, userId: true } });
        r.agentsOff = (await db.agentProfile.updateMany({ where: { slug: { in: ["demo", "demo-sub"] } },
          data: { status: "rejected", penaltyStatus: "banned", penaltyNote: "演示代理上线清理停用" } })).count;
        if (demoProfiles.length)
          await db.user.updateMany({ where: { id: { in: demoProfiles.map(x => x.userId) } }, data: { tokenVersion: { increment: 1 } } });
        // 示例产品只下架不删除（改真实价/库存后可重新上架）
        r.productsOff = (await db.product.updateMany({ where: { slug: { in: demoSlugs }, active: true },
          data: { active: false, status: "inactive", featured: false } })).count;
        await logOp(user, "admin.demo.cleanup", JSON.stringify(r));
        return NextResponse.json({ ok: true, result: r }); }
      default: return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Erro" }, { status: 500 });
  }
}

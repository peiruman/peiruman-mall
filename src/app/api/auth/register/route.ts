import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { encryptField, sensitivePair, sensitiveWhere, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
import { hashPassword, createToken, setAuthCookie } from "@/lib/auth";
import { validateDocument, validateIdentityImage } from "@/lib/identity";
import { ruleSettings } from "@/lib/rules";
import { sendVerificationEmail, mailFailureMessage } from "@/lib/mail";
import { validatePassword } from "@/lib/password";
import { verifyCaptcha, botSignals, isDisposableEmail, validateBrPhone } from "@/lib/captcha";


async function resendIfUnverified(email: string) {
  const existing = await db.user.findUnique({ where: { email } });
  if (!existing || existing.emailVerifiedAt) return null;
  const last = await db.emailOutbox.findFirst({ where: { toEmail: email, purpose: "verify_email" }, orderBy: { createdAt: "desc" } });
  const wait = last ? 60 - Math.floor((Date.now() - last.createdAt.getTime()) / 1000) : 0;
  if (wait > 0) return { resent: false, wait };
  const today = await db.emailOutbox.count({ where: { toEmail: email, purpose: "verify_email", createdAt: { gt: new Date(Date.now() - 24 * 3600e3) } } });
  if (today >= 10) return { resent: false, wait: 0 };
  try { const r = await sendVerificationEmail(existing.id, existing.email); return { resent: !!r.ok && !r.demo, wait: 0 }; }
  catch { return { resent: false, wait: 0 }; }
}

export async function POST(req: Request) {
  const b = await req.json();
  const rules = await ruleSettings();
  if (rules.pauseRegister)
    return NextResponse.json({ error: `${rules.maintenanceNoticePt} / ${rules.maintenanceNoticeZh}`, code: "PAUSED" }, { status: 503 });
  b.email = String(b.email || "").trim().toLowerCase();
  b.name = String(b.name || "").trim().replace(/\s+/g, " ");
  // 防机器人：蜜罐/瞬间提交/算术验证码
  if (botSignals(b)) return NextResponse.json({ error: "Verificação falhou, tente novamente / 人机验证失败，请重试", code: "BOT" }, { status: 400 });
  if (!verifyCaptcha(b.captchaToken, b.captchaAnswer))
    return NextResponse.json({ error: "Resposta da verificação incorreta / 验证码答案不正确，请刷新重试", code: "CAPTCHA" }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) || b.name.length < 3 || /^\d+$/.test(b.name))
    return NextResponse.json({ error: "Confira nome completo e e-mail / 请填写真实姓名和正确邮箱" }, { status: 400 });
  if (isDisposableEmail(b.email))
    return NextResponse.json({ error: "Use um e-mail permanente / 请使用长期邮箱注册，一次性邮箱不受理" }, { status: 400 });
  const phone = validateBrPhone(b.phone);
  if (!phone.ok) return NextResponse.json({ error: "WhatsApp obrigatório (DDD + número) / 必须填写巴西 WhatsApp 手机号（区号+号码）" }, { status: 400 });
  const pw = validatePassword(b.password); // 顾客/代理注册统一强度：≥8位含字母+数字，太简单拒绝
  if (!pw.ok) return NextResponse.json({ error: pw.error, code: "WEAK_PASSWORD" }, { status: 400 });
  const role = b.role === "agent" ? "agent" : "customer";
  let doc: ReturnType<typeof validateDocument> | null = null;
  let image: ReturnType<typeof validateIdentityImage> | null = null;
  if (role === "customer") {
    // 买家实名：CPF/CNPJ 必填且校验位正确，一证一号，防机器人/虚假订单
    doc = validateDocument(b.documentType || (String(b.document || "").replace(/\D/g, "").length === 14 ? "cnpj" : "cpf"), b.document);
    if (!doc.ok) return NextResponse.json({ error: doc.error || "CPF obrigatório / 必须填写 CPF", code: "DOCUMENT" }, { status: 400 });
    const dupUser = await db.user.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.userDocument) });
    const dupAgent = await db.agentProfile.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument) });
    if (dupUser || dupAgent) {
      const r = dupUser && dupUser.email === b.email ? await resendIfUnverified(b.email) : null;
      return NextResponse.json({ error: r?.resent
        ? "Conta já existe e o e-mail ainda não foi confirmado. Reenviamos o link de confirmação; confira entrada e spam, ou faça login e toque em reenviar. / 账号已注册但邮箱未验证，验证邮件已重发，请查收件箱和垃圾箱；也可登录后点重发。"
        : "CPF/CNPJ já cadastrado. Faça login ou recupere a senha; se o e-mail não foi confirmado, faça login e toque em reenviar. / 该 CPF 已注册，请直接登录或找回密码；邮箱未验证的，登录后点重发验证邮件。",
        code: "DOCUMENT_EXISTS", verificationResent: !!r?.resent }, { status: 400 });
    }
  }
  if (role === "agent") {
    // 实名严控：代理注册必须二选一填写合法 CPF/CNPJ，并上传证件照片进入审核
    doc = validateDocument(b.documentType, b.document);
    if (!doc.ok) return NextResponse.json({ error: doc.error }, { status: 400 });
    image = validateIdentityImage(b.identityImageData);
    if (!image.ok) return NextResponse.json({ error: image.error }, { status: 400 });
    const duplicate = await db.agentProfile.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument) });
    const dupUserDoc = await db.user.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.userDocument) });
    if (duplicate || dupUserDoc) return NextResponse.json({ error: "CPF/CNPJ já cadastrado como revendedor / 该 CPF/CNPJ 已注册代理" }, { status: 400 });
  }
  const exists = await db.user.findUnique({ where: { email: b.email } });
  if (exists) {
    const r = await resendIfUnverified(b.email);
    return NextResponse.json({ error: r?.resent
      ? "E-mail já cadastrado e ainda não confirmado. Reenviamos o link; confira entrada e spam. / 该邮箱已注册但未验证，验证邮件已重发，请查收件箱和垃圾箱。"
      : "E-mail já cadastrado. Faça login; se ainda não confirmou, toque em reenviar na sua conta. / 该邮箱已注册，请登录；未验证的在账户页点重发。",
      code: "EMAIL_EXISTS", verificationResent: !!r?.resent }, { status: 400 });
  }
  const userDocPair = sensitivePair(doc?.digits, SENSITIVE_CONTEXTS.userDocument); // CPF 密文+盲索引双写
  const user = await db.user.create({ data: { email: b.email, name: b.name, passwordHash: hashPassword(b.password), role, phone: phone.digits, document: userDocPair.cipher, documentBlindIndex: userDocPair.blindIndex, documentType: doc?.type || null } });
  if (role === "agent" && doc && image) {
    const slug = (b.slug || b.name).toLowerCase().replace(/[^a-z0-9-]/g, "") || `loja-${user.id.slice(0, 6)}`;
    const slugTaken = await db.agentProfile.findUnique({ where: { slug } });
    const parent = b.inviteCode ? await db.agentProfile.findFirst({ where: { OR: [{ inviteCode: b.inviteCode }, { slug: b.inviteCode }] } }) : null;
    const agentDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.agentDocument);
    const agentPixPair = sensitivePair(b.pixKey, SENSITIVE_CONTEXTS.agentPixKey);
    const profile = await db.agentProfile.create({ data: {
      userId: user.id, slug: slugTaken ? `${slug}-${user.id.slice(0, 4)}` : slug,
      storeName: b.storeName || b.name, pixKey: agentPixPair.cipher, pixKeyBlindIndex: agentPixPair.blindIndex,
      document: agentDocPair.cipher, documentBlindIndex: agentDocPair.blindIndex, documentType: doc.type, identityStatus: "pending", identitySubmittedAt: new Date(),
      status: "pending", agreementVersion: rules.agreementVersion, agreementAcceptedAt: new Date(), invitedById: parent?.id || null, inviteCode: `PM-${user.id.slice(0, 6).toUpperCase()}` } });
    await db.identityDocument.create({ data: {
      agentId: profile.id, fileName: String(b.identityImageName || "documento").slice(0, 120),
      mimeType: image.mimeType!, imageData: encryptField(b.identityImageData, `identity:${profile.id}:imageData`) } }); // 证件图加密落库
  }
  // 验证邮件：失败/演示模式必须明确告知用户，不再静默吞错假装已发送
  let mailResult: { ok: boolean; demo?: boolean } = { ok: false };
  try { mailResult = await sendVerificationEmail(user.id, user.email); }
  catch (e: any) { console.error(`[mail] verify send exception user=${user.id} error=${e?.message || e}`); }
  const sent = mailResult.ok && !mailResult.demo;
  setAuthCookie(createToken(user.id, user.role, user.tokenVersion));
  return NextResponse.json({ ok: true, emailVerificationSent: sent,
    emailVerificationWarning: sent ? undefined : mailFailureMessage(mailResult),
    redirect: role === "agent" ? "/agent/identidade" : `/conta?verify=${sent ? "sent" : "failed"}` });
}

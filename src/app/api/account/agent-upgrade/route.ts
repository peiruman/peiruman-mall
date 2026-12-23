import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, createToken, setAuthCookie } from "@/lib/auth";
import { validateDocument } from "@/lib/identity";
import { ruleSettings } from "@/lib/rules";
import { sensitivePair, sensitiveWhere, plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";

// 已登录顾客升级代理：给当前用户建 AgentProfile(pending)，角色切 agent。
// 安全：一证一号——document 必须与本人账号证件一致（已绑定时），且不得被其他用户/代理占用；
// slug 唯一；实名证件照片在 /agent/identidade 补交，审核通过前铺货/店铺/提现锁定。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Faça login primeiro / 请先登录" }, { status: 401 });
  if (user.role === "admin") return NextResponse.json({ error: "Conta da loja não pode virar revendedor / 商家账号不能升级代理" }, { status: 403 });
  if (user.agentProfile) return NextResponse.json({ ok: true, already: true, redirect: "/agent" });
  const b = await req.json().catch(() => ({}));
  const storeName = String(b.storeName || "").trim().slice(0, 60);
  if (!storeName) return NextResponse.json({ error: "Informe o nome da loja / 请填写店铺名" }, { status: 400 });
  const slug = String(b.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  if (slug.length < 3) return NextResponse.json({ error: "Slug da loja: mín. 3 letras/números / 店铺链接至少3个字母或数字" }, { status: 400 });
  if (await db.agentProfile.findUnique({ where: { slug } }))
    return NextResponse.json({ error: "Slug já usado, escolha outro / 该店铺链接已被占用，请换一个" }, { status: 400 });
  const doc = validateDocument(b.documentType || (String(b.document || "").replace(/\D/g, "").length === 14 ? "cnpj" : "cpf"), b.document);
  if (!doc.ok) return NextResponse.json({ error: doc.error || "CPF/CNPJ inválido / 证件号无效", code: "DOCUMENT" }, { status: 400 });
  const myDoc = plainSensitive((user as any).document, SENSITIVE_CONTEXTS.userDocument) || null;
  if (myDoc && myDoc !== doc.digits)
    return NextResponse.json({ error: "Documento diferente do cadastrado na conta / 证件须与本人账号绑定的 CPF/CNPJ 一致" }, { status: 400 });
  const dupAgent = await db.agentProfile.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument) });
  const dupUser = await db.user.findFirst({ where: { ...sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.userDocument), NOT: { id: user.id } } });
  if (dupAgent || dupUser)
    return NextResponse.json({ error: "CPF/CNPJ já cadastrado como revendedor / 该 CPF/CNPJ 已注册代理（一证一号）" }, { status: 400 });
  const rules = await ruleSettings();
  const parent = b.inviteCode ? await db.agentProfile.findFirst({ where: { OR: [{ inviteCode: String(b.inviteCode) }, { slug: String(b.inviteCode) }] } }) : null;
  const profile = await db.$transaction(async (tx) => {
    const agentDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.agentDocument);
    const userDocPair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.userDocument);
    const prof = await tx.agentProfile.create({ data: {
      userId: user.id, slug, storeName,
      document: agentDocPair.cipher, documentBlindIndex: agentDocPair.blindIndex, documentType: doc.type,
      identityStatus: "unsubmitted", status: "pending",
      agreementVersion: rules.agreementVersion, agreementAcceptedAt: new Date(),
      invitedById: parent?.id || null, inviteCode: `PM-${user.id.slice(0, 6).toUpperCase()}` } });
    await tx.user.update({ where: { id: user.id }, data: {
      role: "agent", ...(myDoc ? {} : { document: userDocPair.cipher, documentBlindIndex: userDocPair.blindIndex, documentType: doc.type }) } });
    return prof;
  });
  setAuthCookie(createToken(user.id, "agent", user.tokenVersion));
  return NextResponse.json({ ok: true, slug: profile.slug, redirect: "/agent/identidade" });
}

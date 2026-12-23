import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { validateDocument } from "@/lib/identity";
import { validateBrPhone } from "@/lib/captcha";
import { sensitivePair, sensitiveWhere, plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
// 老顾客补齐 CPF/手机（新注册已必填）；CPF 一经绑定不可随意更改，防一号多用
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Login necessário / 请先登录" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const data: any = {};
  if (b.document) {
    const doc = validateDocument(b.documentType || (String(b.document).replace(/\D/g, "").length === 14 ? "cnpj" : "cpf"), b.document);
    if (!doc.ok) return NextResponse.json({ error: doc.error }, { status: 400 });
    if ((user as any).document && plainSensitive((user as any).document, SENSITIVE_CONTEXTS.userDocument) !== doc.digits)
      return NextResponse.json({ error: "CPF já vinculado à conta. Fale com o suporte para trocar. / CPF 已绑定本账户，如需更换请联系客服" }, { status: 400 });
    const dup = await db.user.findFirst({ where: { ...sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.userDocument), id: { not: user.id } } });
    const dupAgent = await db.agentProfile.findFirst({ where: { ...sensitiveWhere("document", "documentBlindIndex", doc.digits, SENSITIVE_CONTEXTS.agentDocument), userId: { not: user.id } } });
    if (dup || dupAgent) return NextResponse.json({ error: "CPF/CNPJ já cadastrado em outra conta / 该 CPF/CNPJ 已被其他账户使用" }, { status: 400 });
    const pair = sensitivePair(doc.digits, SENSITIVE_CONTEXTS.userDocument);
    data.document = pair.cipher; data.documentBlindIndex = pair.blindIndex; data.documentType = doc.type;
  }
  if (b.phone) {
    const phone = validateBrPhone(b.phone);
    if (!phone.ok) return NextResponse.json({ error: "WhatsApp inválido (DDD + número) / 请填写正确的巴西手机号（区号+号码）" }, { status: 400 });
    data.phone = phone.digits;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nada para salvar / 无可保存内容" }, { status: 400 });
  await db.user.update({ where: { id: user.id }, data });
  return NextResponse.json({ ok: true });
}

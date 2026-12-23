import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { consumeAuthToken } from "@/lib/mail";
import { hashPassword } from "@/lib/auth";
import { validatePassword } from "@/lib/password";
export async function POST(req: Request) {
  const b = await req.json();
  const pw = validatePassword(b.password);
  if (!pw.ok) return NextResponse.json({ error: pw.error, code: "WEAK_PASSWORD" }, { status: 400 });
  // 重置链接与员工激活链接共用本入口：均为一次性、限时、原子消费（用过/过期即失效）
  const t = await consumeAuthToken(b.token, "reset_password")
    || await consumeAuthToken(b.token, "staff_activation");
  if (!t) return NextResponse.json({ error: "Link inválido ou expirado / 链接无效或过期（激活链接过期请超级管理员在员工页重发）" }, { status: 400 });
  const owner = await db.user.findUnique({ where: { id: t.userId }, select: { email: true, role: true } });
  if (!owner || owner.email.toLowerCase() !== t.email.toLowerCase())
    return NextResponse.json({ error: "Link inválido ou expirado / 链接无效或过期" }, { status: 400 });
  await db.user.update({ where: { id: t.userId }, data: { passwordHash: hashPassword(b.password),
    tokenVersion: { increment: 1 }, mustChangePassword: false, staffActivationPending: false } });
  return NextResponse.json({ ok: true, activated: t.purpose === "staff_activation",
    message: t.purpose === "staff_activation" ? "Conta ativada ✓ faça login / 账号已激活，请用新密码登录" : undefined });
}

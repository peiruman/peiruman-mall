import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { consumeAuthToken } from "@/lib/mail";
import { hashPassword } from "@/lib/auth";
import { validatePassword } from "@/lib/password";
export async function POST(req: Request) {
  const b = await req.json();
  const pw = validatePassword(b.password);
  if (!pw.ok) return NextResponse.json({ error: pw.error, code: "WEAK_PASSWORD" }, { status: 400 });
  const t = await consumeAuthToken(b.token, "reset_password");
  if (!t) return NextResponse.json({ error: "Link inválido ou expirado / 链接无效或过期" }, { status: 400 });
  await db.user.update({ where: { id: t.userId }, data: { passwordHash: hashPassword(b.password), tokenVersion: { increment: 1 }, mustChangePassword: false } });
  return NextResponse.json({ ok: true });
}

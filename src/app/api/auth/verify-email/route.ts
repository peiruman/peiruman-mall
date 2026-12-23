import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { consumeAuthToken, sendVerificationEmail, mailFailureMessage } from "@/lib/mail";
import { getCurrentUser } from "@/lib/auth";
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const t = await consumeAuthToken(token, "verify_email");
  if (!t) return NextResponse.json({ error: "Link inválido ou expirado / 链接无效或过期" }, { status: 400 });
  // 令牌邮箱必须与账号当前邮箱一致（改邮箱后旧验证链接不得验证新邮箱）
  const owner = await db.user.findUnique({ where: { id: t.userId }, select: { email: true } });
  if (!owner || owner.email.toLowerCase() !== t.email.toLowerCase())
    return NextResponse.json({ error: "Link inválido ou expirado / 链接无效或过期" }, { status: 400 });
  await db.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: new Date() } });
  return NextResponse.json({ ok: true, verified: true });
}
export async function POST() { // 重发验证邮件
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Login necessário" }, { status: 401 });
  if (user.emailVerifiedAt) return NextResponse.json({ ok: true, already: true });
  // 重发冷却 60 秒 + 每日上限 10 封，防刷爆邮箱/触发服务商限流
  const last = await db.emailOutbox.findFirst({ where: { toEmail: user.email.toLowerCase(), purpose: "verify_email" }, orderBy: { createdAt: "desc" } });
  const wait = last ? 60 - Math.floor((Date.now() - last.createdAt.getTime()) / 1000) : 0;
  if (wait > 0) return NextResponse.json({ ok: false, code: "COOLDOWN", waitSeconds: wait,
    error: `Aguarde ${wait}s para reenviar / 请等 ${wait} 秒再重发（先看垃圾邮件箱）` }, { status: 429 });
  const today = await db.emailOutbox.count({ where: { toEmail: user.email.toLowerCase(), purpose: "verify_email", createdAt: { gt: new Date(Date.now() - 24 * 3600e3) } } });
  if (today >= 10) return NextResponse.json({ ok: false, code: "DAILY_LIMIT",
    error: "Limite diário de reenvios atingido, fale com o suporte / 今日重发次数已达上限，请联系客服" }, { status: 429 });
  let r: { ok: boolean; demo?: boolean } = { ok: false };
  try { r = await sendVerificationEmail(user.id, user.email); }
  catch (e: any) { console.error(`[mail] verify resend exception user=${user.id} error=${e?.message || e}`); }
  if (!r.ok || r.demo) return NextResponse.json({ ok: false, demo: !!r.demo, error: mailFailureMessage(r) }, { status: 502 });
  return NextResponse.json({ ok: true, cooldownSeconds: 60 });
}

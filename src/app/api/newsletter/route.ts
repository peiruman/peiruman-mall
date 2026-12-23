import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
// Newsletter 订阅（首页/页脚邮箱收集，LGPD 同意文案在前端）
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return NextResponse.json({ ok: false, error: "E-mail inválido / 邮箱格式不正确" }, { status: 400 });
  await db.newsletterSubscriber.upsert({
    where: { email },
    update: { lang: b.lang === "zh" ? "zh" : "pt", source: String(b.source || "home").slice(0, 30) },
    create: { email, lang: b.lang === "zh" ? "zh" : "pt", source: String(b.source || "home").slice(0, 30) },
  });
  return NextResponse.json({ ok: true });
}

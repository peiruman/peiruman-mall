import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/mail";
import { sensitiveWhere, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
// 限流防枚举：同IP+标识 60秒冷却、每小时最多3次（内存，单实例）
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now(); const arr = (hits.get(key) || []).filter(t => now - t < 3600_000);
  if (arr.length && now - arr[arr.length - 1] < 60_000) return true;
  if (arr.length >= 3) return true;
  arr.push(now); hits.set(key, arr); return false;
}
function maskEmail(email: string) {
  const [name, domain] = email.split("@"); if (!domain) return "***";
  return `${name.slice(0, 1)}***@${domain}`;
}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const document = String(b.document || "").replace(/\D/g, "");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const generic = "Se a conta existir, enviamos o link para o e-mail cadastrado / 如账号存在，重置链接已发到注册邮箱，请查收（含垃圾箱）";
  if (limited(`${ip}:${email || document}`))
    return NextResponse.json({ ok: true, message: generic }); // 统一提示不暴露限流/存在性
  const user = email ? await db.user.findUnique({ where: { email } })
    : document.length >= 11 ? await db.user.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", document, SENSITIVE_CONTEXTS.userDocument) }) : null; // 盲索引找回，兼容明文旧值
  if (!user) return NextResponse.json({ ok: true, message: generic });
  await sendPasswordResetEmail(user.id, user.email);
  return NextResponse.json({ ok: true, message: generic, maskedEmail: maskEmail(user.email) });
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
// 买家站内通知中心：付款/发货/签收/退货/退款/提现
async function scope() {
  const user = await getCurrentUser();
  if (!user) return null;
  // 访客单通知按邮箱合并仅限已验证邮箱，防冒用他人邮箱读其通知
  const or: any[] = [{ userId: user.id }];
  if (user.emailVerifiedAt) or.push({ userId: null, email: user.email });
  return { user, where: { audience: "customer", OR: or } as any };
}
export async function GET() {
  const s = await scope(); if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  const list = await db.notification.findMany({ where: s.where, orderBy: { createdAt: "desc" }, take: 50,
    select: { id: true, type: true, titlePt: true, titleZh: true, bodyPt: true, link: true, read: true, createdAt: true } });
  return NextResponse.json({ ok: true, unread: list.filter(n => !n.read).length, list });
}
export async function POST(req: Request) {
  const s = await scope(); if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (b.all) await db.notification.updateMany({ where: { ...s.where, read: false }, data: { read: true } });
  else if (b.id) await db.notification.updateMany({ where: { ...s.where, id: String(b.id) }, data: { read: true } });
  return NextResponse.json({ ok: true });
}

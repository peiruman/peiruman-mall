import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
async function scope() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (user.role === "admin") return { audience: "admin" };
  if (user.role === "agent" && user.agentProfile) return { audience: "agent", agentId: user.agentProfile.id };
  return null;
}
export async function GET() {
  const where = await scope();
  if (!where) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 50 }),
    db.notification.count({ where: { ...where, read: false } })]);
  return NextResponse.json({ items, unread });
}
export async function POST(req: Request) {
  const where = await scope();
  if (!where) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await req.json().catch(() => ({}));
  const r = await db.notification.updateMany({ where: id ? { ...where, id } : { ...where, read: false }, data: { read: true } });
  const unread = await db.notification.count({ where: { ...where, read: false } });
  return NextResponse.json({ ok: true, updated: r.count, unread });
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "support")) return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const ids: string[] = b.ids || (b.id ? [b.id] : []);
  if (!ids.length) return NextResponse.json({ error: "no ids" }, { status: 400 });
  let res; if (b.action === "block") res = await db.review.updateMany({ where: { id: { in: ids } }, data: { status: "blocked", pinned: false } });
  else if (b.action === "restore") res = await db.review.updateMany({ where: { id: { in: ids } }, data: { status: "visible" } });
  else if (b.action === "pin") res = await db.review.updateMany({ where: { id: { in: ids } }, data: { pinned: true, status: "visible" } });
  else if (b.action === "unpin") res = await db.review.updateMany({ where: { id: { in: ids } }, data: { pinned: false } });
  else if (b.action === "reply") res = await db.review.updateMany({ where: { id: { in: ids } }, data: { reply: String(b.reply || "").slice(0, 500) } });
  else return NextResponse.json({ error: "bad action" }, { status: 400 });
  return NextResponse.json({ ok: true, count: res?.count ?? 0 });
}

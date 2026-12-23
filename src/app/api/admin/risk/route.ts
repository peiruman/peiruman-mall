import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
export async function GET() {
  const user = await getCurrentUser();
  // 风控页含发件箱/处罚信息，仅 system 权限（与菜单映射一致）
  if (!user || user.role !== "admin" || !hasPermission(user, "system"))
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const [events, agents, penalties, outbox] = await Promise.all([
    db.riskEvent.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.agentProfile.findMany({ orderBy: { riskScore: "desc" }, take: 50,
      select: { id: true, storeName: true, slug: true, status: true, riskScore: true, penaltyStatus: true, penaltyNote: true, createdAt: true } }),
    db.penaltyLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    // 发件箱字段白名单：绝不下发 demoLink/bodyHtml/bodyText（含重置/验证令牌）
    db.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 50,
      select: { id: true, toEmail: true, subject: true, purpose: true, status: true, error: true, createdAt: true, sentAt: true } })]);
  return NextResponse.json({ ok: true, events, agents, penalties, outbox });
}

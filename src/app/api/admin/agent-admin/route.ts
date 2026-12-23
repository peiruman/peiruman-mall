import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { penalizeAgent } from "@/lib/risk";

// 代理管理补齐：佣金比例/等级任意编辑、冻结/解冻/封禁/警告。
// （审核通过/拒绝/停用/重新启用走既有 agent.review；处罚原入口在 risco 页需 system 权限，
//  这里给 agents 权限的运营同一能力，复用 penalizeAgent 写处罚日志+通知代理。）
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "agents"))
    return NextResponse.json({ error: "Sem permissão / 无代理管理权限" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || !b.id) return NextResponse.json({ error: "请求格式错误" }, { status: 400 });

  const agent = await db.agentProfile.findUnique({ where: { id: String(b.id) } });
  if (!agent) return NextResponse.json({ error: "代理不存在" }, { status: 404 });

  if (b.action === "commission") {
    // 前端传百分比（如 15 = 15%），服务端存小数；上限与既有 agent.review 一致 25%
    const pct = Number(b.commissionPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 25)
      return NextResponse.json({ error: "佣金比例须在 0%~25% 之间" }, { status: 400 });
    const level = ["bronze", "silver", "gold"].includes(b.level) ? b.level : agent.level;
    const rate = Math.round(pct * 100) / 10000;
    await db.agentProfile.update({ where: { id: agent.id }, data: { commissionRate: rate, level } });
    await logOp(user, "admin.agent.commission",
      `${agent.slug} 佣金 ${(agent.commissionRate * 100).toFixed(1)}%->${pct}% 等级 ${agent.level}->${level}`);
    return NextResponse.json({ ok: true, message: `${agent.storeName} 佣金已设为 ${pct}%（${level}）` });
  }

  if (b.action === "penalty") {
    const penalty = String(b.penalty || "");
    if (!["warn", "freeze", "unfreeze", "ban"].includes(penalty))
      return NextResponse.json({ error: "未知处罚操作" }, { status: 400 });
    const reason = String(b.reason || "").trim().slice(0, 300);
    if ((penalty === "freeze" || penalty === "ban") && !reason)
      return NextResponse.json({ error: "冻结/封禁必须填写原因（会通知代理）" }, { status: 400 });
    const updated = await penalizeAgent(agent.id, penalty, reason || "商家后台操作", user.email);
    await logOp(user, "admin.agent.penalty", `${agent.slug} ${agent.penaltyStatus}->${updated.penaltyStatus} ${reason}`);
    const label: Record<string, string> = { warn: "已警告", freeze: "已冻结", unfreeze: "已解冻", ban: "已封禁并停用" };
    return NextResponse.json({ ok: true, penaltyStatus: updated.penaltyStatus, message: `${agent.storeName} ${label[penalty]}` });
  }

  return NextResponse.json({ error: "未知操作" }, { status: 400 });
}

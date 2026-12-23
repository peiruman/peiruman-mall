import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, createToken, setAuthCookie, clearAuthCookie } from "@/lib/auth";
import { logOp } from "@/lib/pricing";

// 退出设备：tokenVersion+1 使所有旧 token 立即失效（见 lib/auth getCurrentUser 的 tv 校验）。
// 默认（商家后台「账号安全」）：只退其他设备，当前会话换新 cookie 不掉线。
// includeCurrent=true（代理「我的」页「退出所有设备」）：含本机全部失效并清 cookie，
// 前端随后跳登录页——点了必须有明确结果，不能像没反应。
// 任何已登录用户可用；未登录返回 403。管理员预览代理后台时退的是管理员本人账号，不影响代理账号。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sem permissão / 未登录" }, { status: 403 });
  const body = await req.json().catch(() => ({} as any));
  const includeCurrent = body?.includeCurrent === true;
  const updated = await db.user.update({ where: { id: user.id },
    data: { tokenVersion: { increment: 1 } } });
  if (includeCurrent) clearAuthCookie();
  else setAuthCookie(createToken(updated.id, updated.role, updated.tokenVersion));
  await logOp(updated, "auth.logout_all", includeCurrent ? "退出所有设备（含本机）" : "退出所有其他设备");
  return NextResponse.json({ ok: true, includeCurrent,
    message: includeCurrent
      ? "已退出所有设备，请重新登录 / Todas as sessões foram encerradas"
      : "已退出所有其他设备，本机保持登录 / Outras sessões foram encerradas" });
}

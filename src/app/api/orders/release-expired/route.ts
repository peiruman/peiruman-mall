import { NextResponse } from "next/server";
import { releaseExpiredReservations } from "@/lib/reservations";
import { getCurrentUser } from "@/lib/auth";
// 支付超时释放：仅管理员或带 CRON_SECRET 的定时任务可调，不回传订单号
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = (secret && req.headers.get("x-cron-secret") === secret) || (await getCurrentUser())?.role === "admin";
  if (!ok) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const r = await releaseExpiredReservations();
  return NextResponse.json({ ok: true, released: r.released });
}
export const POST = handle; export const GET = handle;

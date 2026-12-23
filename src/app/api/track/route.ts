import { NextResponse } from "next/server";
import { db } from "@/lib/db";
// 推广链接点击统计：代理店铺页/分享落地时上报渠道
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!b.agentSlug) return NextResponse.json({ ok: false }, { status: 400 });
  const channel = ["whatsapp", "instagram", "facebook", "tiktok", "google"].includes(b.channel) ? b.channel : "direct";
  await db.linkClick.create({ data: { agentSlug: b.agentSlug, channel, path: b.path || "/" } }).catch(() => {});
  return NextResponse.json({ ok: true });
}

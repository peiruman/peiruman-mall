import { NextResponse } from "next/server";
import { runAutomations, cronSecretOk } from "@/lib/growth";
// 定时任务入口：请求头 x-cron-secret 须与后台设置 cronSecret / 环境变量 CRON_SECRET 一致
export async function POST(req: Request) {
  if (!(await cronSecretOk(req))) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  return NextResponse.json({ ok: true, result: await runAutomations() });
}

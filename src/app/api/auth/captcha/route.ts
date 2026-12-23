import { NextResponse } from "next/server";
import { createCaptcha } from "@/lib/captcha";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({ ok: true, ...createCaptcha() }, { headers: { "Cache-Control": "no-store" } });
}

import { NextResponse } from "next/server";
import { checkGiftCard } from "@/lib/growth";
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const r = await checkGiftCard(b.code || "");
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}

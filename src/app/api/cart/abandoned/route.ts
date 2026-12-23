import { NextResponse } from "next/server";
import { captureAbandonedCart } from "@/lib/growth";
// 结账页填邮箱/电话后捕获弃购购物车（服务端现价校验）
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const cart = await captureAbandonedCart(b).catch(() => null);
  return NextResponse.json({ ok: !!cart, token: cart?.token || null });
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export async function POST(req: Request) {
  const { code, subtotal, agentSlug } = await req.json();
  const coupon = await db.coupon.findUnique({ where: { code: (code || "").toUpperCase() }, include: { agent: true } });
  const now = new Date();
  if (!coupon || !coupon.active || coupon.status !== "approved"
    || (coupon.startsAt && coupon.startsAt > now) || (coupon.expiresAt && coupon.expiresAt < now)
    || (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit))
    return NextResponse.json({ ok: false, error: "Cupom inválido ou expirado" });
  if (coupon.agentId && coupon.agent?.slug !== agentSlug)
    return NextResponse.json({ ok: false, error: "Cupom válido apenas na loja do revendedor" });
  if (subtotal < coupon.minOrder) return NextResponse.json({ ok: false, error: `Pedido mínimo R$ ${coupon.minOrder}` });
  const discount = coupon.type === "percent" ? subtotal * coupon.value / 100 : coupon.value;
  return NextResponse.json({ ok: true, discount });
}

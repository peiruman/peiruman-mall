import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { releaseReservation } from "@/lib/reservations";
// 买家自助取消未付款订单（订单号+邮箱核验），释放预留/券/销量/佣金
export async function POST(req: Request) {
  const b = await req.json();
  const order = await db.order.findFirst({ where: { code: String(b.code||"").toUpperCase(), customerEmail: String(b.email||"").trim().toLowerCase() } });
  if (!order) return NextResponse.json({ error: "Pedido não encontrado / 订单不存在或邮箱不符" }, { status: 404 });
  if (order.status !== "created" || order.paymentStatus === "paid")
    return NextResponse.json({ error: "Só pedidos não pagos podem ser cancelados aqui; pagos use devolução / 已付款订单请走退货退款" }, { status: 400 });
  await releaseReservation(order.id, "cancel");
  await db.order.update({ where: { id: order.id }, data: { status: "cancelled", paymentStatus: "cancelled" } });
  return NextResponse.json({ ok: true, status: "cancelled" });
}

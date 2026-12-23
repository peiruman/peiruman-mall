import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { checkCompliance } from "@/lib/compliance";
export const dynamic = "force-dynamic";
// 消费者写评价：须已签收订单（订单号+邮箱核验），敏感词过滤，同一订单同一产品限一条
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const { orderCode, email, productId, rating, comment, author } = b;
  if (!orderCode || !email || !productId || !comment?.trim())
    return NextResponse.json({ error: "订单号/邮箱/产品/评价必填" }, { status: 400 });
  const order = await db.order.findUnique({ where: { code: String(orderCode).trim() }, include: { items: true } });
  if (!order || order.customerEmail.toLowerCase() !== String(email).trim().toLowerCase())
    return NextResponse.json({ error: "订单不存在或邮箱不符 / Pedido não encontrado" }, { status: 404 });
  if (order.status !== "delivered")
    return NextResponse.json({ error: "订单签收后才能评价 / Avalie após a entrega" }, { status: 400 });
  if (!order.items.some(i => i.productId === productId))
    return NextResponse.json({ error: "该订单没有此产品" }, { status: 400 });
  const dup = await db.review.findFirst({ where: { orderCode: order.code, productId } });
  if (dup) return NextResponse.json({ error: "该订单已评价过此产品" }, { status: 409 });
  const hits = await checkCompliance([comment, author]);
  const blocked = hits.length > 0;
  const review = await db.review.create({ data: {
    productId, orderCode: order.code, agentSlug: order.agentSlug,
    author: (author || order.customerName).slice(0, 40),
    rating: Math.min(5, Math.max(1, Number(rating) || 5)),
    comment: String(comment).slice(0, 1000),
    status: blocked ? "blocked" : "visible" } });
  return NextResponse.json({ ok: true, id: review.id, status: review.status,
    message: blocked ? "评价含敏感词，已进入人工审核 / Em análise" : "评价已发布 / Avaliação publicada" });
}

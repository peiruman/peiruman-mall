import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
// 凑单/相关推荐（购物车、空状态用）：热销产品，可排除已在购物车的 slug
export async function GET(req: NextRequest) {
  const exclude = (req.nextUrl.searchParams.get("exclude") || "").split(",").filter(Boolean);
  const products = await db.product.findMany({
    where: { active: true, slug: { notIn: exclude } },
    orderBy: { salesCount: "desc" }, take: 4,
    select: { slug: true, namePt: true, nameZh: true, price: true, imageUrl: true, salesCount: true },
  });
  return NextResponse.json({ ok: true, products });
}

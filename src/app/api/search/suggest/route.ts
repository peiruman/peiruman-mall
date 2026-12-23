import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
// 搜索联想：按名称/品牌/类目匹配，返回产品与类目建议；空查询返回热销词
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (!q) {
    const hot = await db.product.findMany({ where: { active: true }, orderBy: { salesCount: "desc" }, take: 6, select: { namePt: true, nameZh: true, slug: true } });
    return NextResponse.json({ ok: true, hot });
  }
  const [products, categories] = await Promise.all([
    db.product.findMany({
      where: { active: true, OR: [
        { namePt: { contains: q } }, { nameZh: { contains: q } },
        { descPt: { contains: q } }, { brand: { contains: q } },
        { category: { OR: [{ namePt: { contains: q } }, { nameZh: { contains: q } }] } },
      ] },
      orderBy: { salesCount: "desc" }, take: 8,
      select: { slug: true, namePt: true, nameZh: true, price: true, imageUrl: true },
    }),
    db.category.findMany({
      where: { active: true, OR: [{ namePt: { contains: q } }, { nameZh: { contains: q } }] },
      take: 4, select: { slug: true, namePt: true, nameZh: true, icon: true },
    }),
  ]);
  return NextResponse.json({ ok: true, products, categories });
}

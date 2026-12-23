import { db } from "@/lib/db";
import RealLifeAdmin from "./RealLifeAdmin";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requirePermission("homepage"); // 服务端权限守卫：无 homepage 权限不查数据、跳回看板
  const [items, products] = await Promise.all([
    db.realLifePhoto.findMany({ include: { product: { select: { id: true, nameZh: true, namePt: true, slug: true } } },
      orderBy: [{ sort: "asc" }, { createdAt: "desc" }], take: 200 }),
    db.product.findMany({ where: { active: true }, select: { id: true, nameZh: true, namePt: true }, orderBy: { salesCount: "desc" } })]);
  const approved = items.filter(i => i.status === "approved").length;
  const pending = items.filter(i => i.status === "pending").length;
  return <div className="space-y-5">
    <h1 className="text-2xl font-black uppercase tracking-tight">📸 IN REAL LIFE 真人实拍墙
      <span className="text-sm text-gray-400 font-normal"> 共{items.length}张 · 已上架{approved} · 待审核{pending}（审核通过才显示在首页，点图跳关联产品）</span></h1>
    <RealLifeAdmin items={JSON.parse(JSON.stringify(items))} products={products} />
  </div>;
}

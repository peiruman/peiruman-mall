import { db } from "@/lib/db";
import ReviewAdmin from "./ReviewAdmin";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: any) {
  await requirePermission("support"); // 服务端权限守卫：无 support 权限不查数据、跳回看板
  const where: any = {};
  if (searchParams?.status) where.status = searchParams.status;
  if (searchParams?.rating) where.rating = Number(searchParams.rating);
  if (searchParams?.productId) where.productId = searchParams.productId;
  const [items, products, total, blocked] = await Promise.all([
    db.review.findMany({ where, include: { product: true }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 200 }),
    db.product.findMany({ select: { id: true, nameZh: true, namePt: true } }),
    db.review.count(), db.review.count({ where: { status: "blocked" } })]);
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full border text-sm ${active ? "bg-emerald-700 text-white font-bold" : "bg-white"}`;
  return <div className="space-y-5">
    <h1 className="text-2xl font-black">⭐ 评价管理 <span className="text-sm text-gray-400">共{total}条 · 已屏蔽{blocked}条（屏蔽后前台不显示、不计评分，官网与代理店同步）</span></h1>
    <div className="flex flex-wrap gap-2">
      <a className={chip(!searchParams?.status && !searchParams?.rating)} href="/admin/avaliacoes">全部</a>
      <a className={chip(searchParams?.status === "visible")} href="/admin/avaliacoes?status=visible">显示中</a>
      <a className={chip(searchParams?.status === "blocked")} href="/admin/avaliacoes?status=blocked">已屏蔽</a>
      {[5, 4, 3, 2, 1].map(n => <a key={n} className={chip(searchParams?.rating == n)} href={`/admin/avaliacoes?rating=${n}`}>{n}星</a>)}
      <form className="flex gap-2"><select name="productId" defaultValue={searchParams?.productId || ""} className="border rounded-full px-3 py-1.5 text-sm bg-white">
        <option value="">全部产品</option>{products.map(p => <option key={p.id} value={p.id}>{p.nameZh || p.namePt}</option>)}</select>
        <button className="bg-emerald-700 text-white rounded-full px-4 text-sm font-bold">筛选</button></form>
    </div>
    <ReviewAdmin items={JSON.parse(JSON.stringify(items))} />
  </div>;
}

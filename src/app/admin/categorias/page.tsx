import { db } from "@/lib/db";
import CategoryManager from "./CategoryManager";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminCategories() {
  await requirePermission("products"); // 服务端权限守卫：无 products 权限不查数据、跳回看板
  const categories = await db.category.findMany({ orderBy: { sort: "asc" }, include: { _count: { select: { products: true } } } });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">🗂️ 类目管理</h1>
      <p className="text-sm text-gray-500">两级类目：一级大类进顶部导航，鼠标悬停展开二级子类目（mega 菜单），移动端汉堡展开。新增时选父类即为子类目；中葡名+图标+封面，首页装修可调用任意类目做产品栏目。</p>
      <CategoryManager categories={JSON.parse(JSON.stringify(categories))} />
    </div>
  );
}

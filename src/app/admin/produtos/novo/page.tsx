import { db } from "@/lib/db";
import { getAttrTemplates } from "@/lib/attributes";
import ProductPublish from "@/components/ProductPublish";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// Shopee 式新品发布页（?id= 编辑已有商品/草稿）
export default async function NovoProduto({ searchParams }: { searchParams: { id?: string } }) {
  await requirePermission("products"); // 服务端权限守卫：无 products 权限不查数据、跳回看板
  const [categories, templates, product] = await Promise.all([
    db.category.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }] }),
    getAttrTemplates(),
    searchParams.id ? db.product.findUnique({ where: { id: searchParams.id } }) : null,
  ]);
  return <ProductPublish categories={JSON.parse(JSON.stringify(categories))}
    templates={JSON.parse(JSON.stringify(templates))}
    product={product ? JSON.parse(JSON.stringify(product)) : undefined} />;
}

import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { ProductForm, ActionBtn } from "@/components/AdminUI";
import CsvImport from "@/components/CsvImport";
import { VariantEditor } from "@/components/InventoryUI";
import { ProductBulkBar } from "@/components/BulkUI";
import ProductRow from "@/components/ProductRow";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminProducts({ searchParams }: { searchParams: any }) {
  await requirePermission("products"); // 服务端权限守卫：无 products 权限不查数据、跳回看板
  const [products, categories] = await Promise.all([
    db.product.findMany({ where: { ...(searchParams.status ? { status: searchParams.status } : {}), ...(searchParams.q ? { OR: [{ namePt: { contains: searchParams.q } }, { nameZh: { contains: searchParams.q } }, { slug: { contains: searchParams.q } }] } : {}) }, orderBy: searchParams.sort === "sales" ? { salesCount: "desc" } : { createdAt: "desc" }, include: { category: true, variants: { orderBy: { sort: "asc" } } } }),
    db.category.findMany({ orderBy: { sort: "asc" } })]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-black">产品管理</h1><span className="flex flex-wrap gap-2"><a href="/api/admin/export?type=products" download title="导出最新5000个产品 CSV" className="border rounded-full px-4 py-2.5 text-sm font-bold bg-white hover:bg-neutral-100">导出CSV</a><a href="/admin/produtos/novo" className="bg-red-500 text-white font-black rounded-full px-6 py-2.5">＋ 新品发布 Publicar produto</a></span></div>
      <ProductBulkBar products={JSON.parse(JSON.stringify(products.map(p => ({ id: p.id, nameZh: p.nameZh, active: p.active }))))} />
      <CsvImport />
      <ProductForm categories={JSON.parse(JSON.stringify(categories))} />
      <div className="pm-b1-list">
        <div className="pm-b1-list-head"><span className="flex-1">产品 Produto</span><span>成本/供货/零售 Custo/Revenda/Varejo</span><span>库存 Estoque</span><span>状态 Status</span></div>
      {products.map((p, idx) => (
        <ProductRow key={p.id} summary={<>
            <img src={p.imageUrl} alt="" className="w-10 h-12 object-cover rounded-lg bg-cream" />
            <span className="flex-1 min-w-0">{searchParams.sort === "sales" && <b className="text-red-600">#{idx + 1} </b>}<b>{p.nameZh}</b> · {p.namePt}<br />
              <span className="text-gray-400">{p.category.nameZh} · 成本价 {brl(p.costPrice || 0)} · 供货价 {brl(p.agentPrice)} · 零售价 {brl(p.price)}{p.costPrice > 0 && <> · 供货毛利 {brl(p.agentPrice - p.costPrice)}</>} · 佣金 {(p.commissionRate * 100).toFixed(0)}% · 库存 {p.stock} · 销量 {p.salesCount} · {p.status === "draft" ? "草稿 Rascunho" : p.active ? "上架中" : "已下架"}</span></span>
          </>}>
            <a href={`/admin/produtos/novo?id=${p.id}`} className="inline-block bg-emerald-700 text-white text-sm font-bold rounded-full px-4 py-1.5">发布页编辑 Editar</a>
            <ProductForm categories={JSON.parse(JSON.stringify(categories))} product={JSON.parse(JSON.stringify(p))} />
            <VariantEditor product={JSON.parse(JSON.stringify(p))} />
            <ActionBtn body={{ action: "product.delete", id: p.id }} label="删除产品" confirmText="确认删除？" className="text-sm border border-red-300 text-red-600 rounded-full px-3 py-1" />
        </ProductRow>))}
      </div>
    </div>
  );
}

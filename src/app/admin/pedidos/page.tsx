import { db, getSettings } from "@/lib/db";
import OrderManager from "@/components/OrderManager";
import { requirePermission } from "@/lib/adminGuard";
import { getCurrentUser } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/orderDelete";
export const dynamic = "force-dynamic";
export default async function AdminOrders({ searchParams }: { searchParams: any }) {
  await requirePermission("orders"); // 服务端权限守卫：无 orders 权限不查数据、跳回看板
  const canDelete = isSuperAdmin(await getCurrentUser().catch(() => null)); // 删除订单仅超管
  const [orders, settings] = await Promise.all([
    db.order.findMany({ orderBy: { createdAt: "desc" }, take: 500,
      include: { items: true, trackingEvents: { orderBy: { eventAt: "desc" } },
        invoices: { select: { id: true, status: true, number: true, demo: true, issuedAt: true, cancelledAt: true, correctionNote: true }, orderBy: { createdAt: "desc" } },
        returns: { select: { id: true, status: true } } } }),
    getSettings().catch(() => ({} as Record<string, string>)),
  ]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-black">📦 订单查询与管理（自营 + 代理代发）</h1><span className="flex flex-wrap gap-2"><a href="/admin/devolucoes" className="border border-red-200 bg-red-50 text-red-700 rounded-full px-4 py-2 text-sm font-bold hover:bg-red-100">↩️ 退货售后</a><a href="/api/admin/export?type=orders" download title="导出最新5000单 CSV（不含成本价）" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">⬇️ 导出CSV</a></span></div>
      <p className="text-sm text-gray-500">发货流水线：待开票 → 开具发票自动进「已开票」→ 打印面单（100×150mm）进「待发货」→ 选物流商填单号发货进「已发货」，不能跳步（可开启跳过开票）。阶段标签筛选，每阶段可批量开票/批量打单/批量发货。</p>
      <OrderManager orders={JSON.parse(JSON.stringify(orders))} zh canDelete={canDelete} skipInvoice={settings.shipSkipInvoice === "1"}
        initial={{ stage: searchParams.stage, status: searchParams.status, from: searchParams.from, to: searchParams.to, source: searchParams.source, q: searchParams.q, payStatus: searchParams.payStatus, payMethod: searchParams.payMethod }} />
    </div>
  );
}

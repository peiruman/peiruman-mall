import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { paidOrderFinancials, sumFinancials, spDay, spMonth, PROFIT_NOTE, PROFIT_PENDING_LABEL } from "@/lib/financeReport";
export const dynamic = "force-dynamic";
export default async function Dashboard() {
  const user = await getCurrentUser(); // layout 已守卫 admin；利润等财务指标再按 finance 权限点决定是否展示
  const canFinance = hasPermission(user, "finance");
  const since30 = new Date(Date.now() - 31 * 864e5);
  const [orders, products, agents, commissions, totalOrders, revenueAgg, selfCount, agentCount, paidCount,
    financials, recentOrderDates] = await Promise.all([
    db.order.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.product.count(), db.agentProfile.count(),
    db.commission.aggregate({ where: { status: { in: ["pending", "available"] } }, _sum: { amount: true } }),
    db.order.count({ where: { deletedAt: null } }),
    db.order.aggregate({ where: { status: { in: ["paid", "shipped", "delivered"] } }, _sum: { total: true } }),
    db.order.count({ where: { agentSlug: null, deletedAt: null } }),
    db.order.count({ where: { agentSlug: { not: null }, deletedAt: null } }),
    db.order.count({ where: { status: "paid" } }),
    paidOrderFinancials(), // 全量已付款订单财务口径（销售额/成本/佣金/利润/代理销售额）
    db.order.findMany({ where: { createdAt: { gte: since30 }, deletedAt: null }, select: { createdAt: true } }),
  ]);
  const revenue = revenueAgg._sum.total || 0;
  const pendingAgents = await db.agentProfile.count({ where: { status: "pending" } });
  const today = spDay(new Date());
  const thisMonth = spMonth(new Date());
  const all = sumFinancials(financials);
  const month = sumFinancials(financials.filter(r => spMonth(r.createdAt) === thisMonth));
  const todayFin = sumFinancials(financials.filter(r => spDay(r.createdAt) === today));
  const agentShare = all.sales ? Math.round(all.agentSales / all.sales * 100) : 0;
  const [lowVars, outVars, pendingReturns, topProduct] = await Promise.all([
    db.productVariant.count({ where: { active: true, stock: { gt: 0 } } }).then(async () =>
      (await db.productVariant.findMany({ where: { active: true }, select: { stock: true, lowStockAt: true } })).filter(v => v.stock <= v.lowStockAt && v.stock > 0).length),
    db.productVariant.count({ where: { active: true, stock: { lte: 0 } } }),
    db.returnRequest.count({ where: { status: "requested" } }),
    db.product.findFirst({ where: { active: true }, orderBy: { salesCount: "desc" }, select: { nameZh: true, salesCount: true } })]);
  // 数据卡可点击筛选到对应列表页
  const cards: [string, any, string][] = [
    ["今日订单", orders.filter(o => spDay(o.createdAt) === today).length, `/admin/pedidos?from=${today}&to=${today}`],
    ["今日营业额（已付款）", brl(todayFin.sales), `/admin/pedidos?from=${today}&to=${today}`],
    ["本月营业额（已付款）", brl(month.sales), `/admin/pedidos?from=${thisMonth}-01&to=${today}`],
    ...(canFinance ? [["本月利润（估算）", month.profitDisplay === null ? `${PROFIT_PENDING_LABEL}（覆盖 ${(month.costCoverage * 100).toFixed(0)}%）` : brl(month.profitDisplay), "/admin/relatorios#lucro"] as [string, any, string]] : []),
    ["代理销售额（累计）", `${brl(all.agentSales)} · 占${agentShare}%`, "/admin/relatorios#agentes"],
    ["自营销售额（累计）", brl(all.selfSales), "/admin/pedidos?source=self"],
    ["客单价（已付款）", brl(all.orders ? all.sales / all.orders : 0), "/admin/pedidos?status=paid"],
    ["待发货（已付款）", paidCount, "/admin/pedidos?status=paid"],
    ["总销售额（已付款）", brl(revenue), "/admin/pedidos?status=paid"],
    ["订单总数", totalOrders, "/admin/pedidos"],
    ["⚠️ 低库存 SKU", lowVars, "/admin/estoque?filter=low"],
    ["🚫 缺货 SKU", outVars, "/admin/estoque?filter=out"],
    ["🔥 热销排行", topProduct ? `${topProduct.nameZh} · ${topProduct.salesCount}` : "-", "/admin/produtos?sort=sales"],
    ["产品数", products, "/admin/produtos"],
    ["待审核代理", pendingAgents, "/admin/agentes?status=pending"],
    ["代理总数", agents, "/admin/agentes"],
    ["↩️ 退货待审核", pendingReturns, "/admin/devolucoes?status=requested"],
    ["待结算+可提现佣金", brl(commissions._sum.amount || 0), "/admin/financeiro"],
    ["自营订单", selfCount, "/admin/pedidos?source=self"],
    ["代理代发订单", agentCount, "/admin/pedidos?source=agent"],
  ];
  return (
    <div>
      <h1 className="text-2xl font-black">数据看板</h1>
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(([k, v, href]) => <a key={k} href={href} className="pm-stat block hover:ring-2 hover:ring-emerald-500 transition cursor-pointer" title="点击查看筛选列表"><div className="k">{k} ›</div><div className="v">{v}</div></a>)}
      </div>
      {canFinance && <p className="mt-3 text-xs text-gray-400">{PROFIT_NOTE}
        本月成本覆盖率 {(month.costCoverage * 100).toFixed(0)}%{month.costCoverage < 1 ? "（未全覆盖，利润不展示，待完善成本）" : ""}。
        明细见 <a className="text-brand font-bold" href="/admin/relatorios#lucro">利润报表</a>。</p>}
      <section className="mt-6 border rounded-3xl p-5 bg-white">
        <h2 className="font-black text-lg">最近30天趋势 <span className="text-xs text-gray-400 font-normal">上：销售额（已付款）· 下：订单量 · 点柱子看当日订单</span></h2>
        {(() => {
          const trend = Array.from({ length: 30 }, (_, i) => {
            const key = spDay(new Date(Date.now() - (29 - i) * 864e5));
            return { key,
              sales: financials.filter(r => spDay(r.createdAt) === key).reduce((sum, r) => sum + r.total, 0),
              count: recentOrderDates.filter(o => spDay(o.createdAt) === key).length };
          });
          const maxSales = Math.max(1, ...trend.map(t => t.sales));
          const maxCount = Math.max(1, ...trend.map(t => t.count));
          return <>
            <div className="mt-4 flex items-end gap-1 h-36">
              {trend.map(t => <a key={t.key} href={`/admin/pedidos?from=${t.key}&to=${t.key}`} title={`${t.key} 销售额 ${brl(t.sales)}`}
                className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0 h-full hover:opacity-70">
                <span className="text-[10px] font-bold text-brand hidden xl:block">{t.sales ? brl(t.sales) : ""}</span>
                <div className="w-full max-w-8 rounded-t-lg bg-gradient-to-t from-[rgb(var(--pm-brand-deep))] to-[rgb(var(--pm-chart-to))]" style={{ height: `${Math.max(3, t.sales / maxSales * 100)}px` }} />
              </a>)}
            </div>
            <div className="mt-2 flex items-end gap-1 h-16 border-t pt-2">
              {trend.map(t => <a key={t.key} href={`/admin/pedidos?from=${t.key}&to=${t.key}`} title={`${t.key} 订单 ${t.count} 单`}
                className="flex-1 flex flex-col items-center justify-end min-w-0 h-full hover:opacity-70">
                <div className="w-full max-w-8 rounded-t-lg bg-amber-400" style={{ height: `${Math.max(3, t.count / maxCount * 44)}px` }} />
                <span className="text-[10px] text-gray-400 mt-1">{t.key.slice(8)}</span>
              </a>)}
            </div>
          </>;
        })()}
      </section>
      <h2 className="mt-8 font-black">最近订单</h2>
      <div className="mt-3 space-y-2">{orders.slice(0, 8).map(o => (
        <a key={o.id} href={`/admin/pedidos?q=${encodeURIComponent(o.code)}`} className="border rounded-xl px-4 py-3 flex justify-between text-sm bg-white hover:ring-2 hover:ring-emerald-500 transition">
          <span><b>{o.code}</b> · {o.customerName}{o.agentSlug ? ` · 代理:${o.agentSlug}` : ""}</span>
          <span>{brl(o.total)} · {o.status}</span>
        </a>))}</div>
    </div>
  );
}

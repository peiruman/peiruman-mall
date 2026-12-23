import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { getLang } from "@/lib/i18n";
import { paidOrderFinancials, sumFinancials, spDay, spMonth, PROFIT_NOTE, PROFIT_PENDING_LABEL } from "@/lib/financeReport";
export const dynamic = "force-dynamic";
// B1 经营工作台：复用原看板全部查询与统计口径，仅按零售/代理/财务/仓储四区重组展示。
// 利润沿用 A 阶段规则：成本覆盖 <100% 显示「待完善成本」，不显示按 0 成本算的数字。
export default async function Dashboard() {
  const user = await getCurrentUser(); // layout 已守卫 admin；利润等财务指标再按 finance 权限点决定是否展示
  const canFinance = hasPermission(user, "finance");
  const zh = getLang() === "zh";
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
  // 数据卡可点击筛选到对应列表页（链接与改版前一致）
  type Card = [string, any, string];
  const retail: Card[] = [
    [zh ? "今日订单" : "Pedidos hoje", orders.filter(o => spDay(o.createdAt) === today).length, `/admin/pedidos?from=${today}&to=${today}`],
    [zh ? "今日营业额（已付款）" : "Vendas hoje (pagas)", brl(todayFin.sales), `/admin/pedidos?from=${today}&to=${today}`],
    [zh ? "本月营业额（已付款）" : "Vendas do mês (pagas)", brl(month.sales), `/admin/pedidos?from=${thisMonth}-01&to=${today}`],
    [zh ? "自营销售额（累计）" : "Vendas próprias (total)", brl(all.selfSales), "/admin/pedidos?source=self"],
    [zh ? "客单价（已付款）" : "Ticket médio (pagos)", brl(all.orders ? all.sales / all.orders : 0), "/admin/pedidos?status=paid"],
    [zh ? "待发货（已付款）" : "A enviar (pagos)", paidCount, "/admin/pedidos?status=paid"],
    [zh ? "总销售额（已付款）" : "Vendas totais (pagas)", brl(revenue), "/admin/pedidos?status=paid"],
    [zh ? "订单总数" : "Total de pedidos", totalOrders, "/admin/pedidos"],
    [zh ? "自营订单" : "Pedidos próprios", selfCount, "/admin/pedidos?source=self"],
    [zh ? "退货待审核" : "Devoluções pendentes", pendingReturns, "/admin/devolucoes?status=requested"],
    [zh ? "热销排行" : "Mais vendido", topProduct ? `${topProduct.nameZh} · ${topProduct.salesCount}` : "-", "/admin/produtos?sort=sales"],
    [zh ? "产品数" : "Produtos", products, "/admin/produtos"],
  ];
  const agentCards: Card[] = [
    [zh ? "代理销售额（累计）" : "Vendas de revendedores (total)", `${brl(all.agentSales)} · ${zh ? "占" : ""}${agentShare}%`, "/admin/relatorios#agentes"],
    [zh ? "代理代发订单" : "Pedidos de revendedores", agentCount, "/admin/pedidos?source=agent"],
    [zh ? "待审核代理" : "Revendedores pendentes", pendingAgents, "/admin/agentes?status=pending"],
    [zh ? "代理总数" : "Total de revendedores", agents, "/admin/agentes"],
  ];
  const finance: Card[] = [
    ...(canFinance ? [[zh ? "本月利润（估算）" : "Lucro do mês (estimado)", month.profitDisplay === null ? `${PROFIT_PENDING_LABEL}（${zh ? "覆盖" : "cobertura"} ${(month.costCoverage * 100).toFixed(0)}%）` : brl(month.profitDisplay), "/admin/relatorios#lucro"] as Card] : []),
    [zh ? "待结算+可提现佣金" : "Comissões a liberar/disponíveis", brl(commissions._sum.amount || 0), "/admin/financeiro"],
  ];
  const warehouse: Card[] = [
    [zh ? "低库存 SKU" : "SKUs com estoque baixo", lowVars, "/admin/estoque?filter=low"],
    [zh ? "缺货 SKU" : "SKUs sem estoque", outVars, "/admin/estoque?filter=out"],
  ];
  const sections: { title: string; gold?: boolean; cards: Card[] }[] = [
    { title: zh ? "零售" : "Varejo", cards: retail },
    { title: zh ? "代理" : "Revendedores", gold: true, cards: agentCards },
    { title: zh ? "财务" : "Financeiro", cards: finance },
    { title: zh ? "仓储" : "Estoque", cards: warehouse },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black">{zh ? "经营工作台" : "Painel de gestão"}</h1>
        {/* 日期筛选：现有看板为固定口径（今日/本月/累计），筛选未接数据，仅 UI 占位，不冒充已生效 */}
        <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-neutral-500 max-w-full">
          {zh ? "日期范围" : "Período"}
          <select disabled aria-label={zh ? "日期范围（未接数据）" : "Período (sem dados ligados)"}
            className="h-10 min-w-0 flex-1 sm:flex-none rounded-xl border border-neutral-300 bg-neutral-100 px-3 text-sm font-bold text-neutral-400 cursor-not-allowed">
            <option>{zh ? "今日 / 本月 / 累计（固定口径）" : "Hoje / mês / total (fixo)"}</option>
          </select>
          <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-[11px] font-black text-neutral-600">{zh ? "筛选未接数据" : "Filtro sem dados"}</span>
        </label>
      </div>
      {sections.map(s => (
        <section key={s.title} className="mt-6">
          <h2 className="flex items-center gap-2 text-base font-black">
            {s.gold && <span className="w-2 h-2 rounded-full bg-[#c6a15b]" aria-hidden />}
            {s.title}
          </h2>
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {s.cards.map(([k, v, href]) => <a key={k} href={href} className="pm-stat block hover:ring-2 hover:ring-black transition cursor-pointer" title={zh ? "点击查看筛选列表" : "Ver lista filtrada"}><div className="k">{k} ›</div><div className="v">{v}</div></a>)}
          </div>
        </section>
      ))}
      {canFinance && <p className="mt-3 text-xs text-gray-400">{PROFIT_NOTE}
        {zh ? "本月成本覆盖率" : "Cobertura de custo do mês"} {(month.costCoverage * 100).toFixed(0)}%{month.costCoverage < 1 ? (zh ? "（未全覆盖，利润不展示，待完善成本）" : " (incompleta; lucro não exibido)") : ""}。
        {zh ? "明细见" : "Detalhes em"} <a className="text-brand font-bold" href="/admin/relatorios#lucro">{zh ? "利润报表" : "relatório de lucro"}</a>。</p>}
      <section className="mt-6 border border-neutral-200 rounded-2xl p-5 bg-white">
        <h2 className="font-black text-lg">{zh ? "最近30天趋势" : "Últimos 30 dias"} <span className="text-xs text-gray-400 font-normal">{zh ? "上：销售额（已付款）· 下：订单量 · 点柱子看当日订单" : "Cima: vendas (pagas) · Baixo: pedidos · Toque para ver o dia"}</span></h2>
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
              {trend.map(t => <a key={t.key} href={`/admin/pedidos?from=${t.key}&to=${t.key}`} title={`${t.key} ${zh ? "销售额" : "vendas"} ${brl(t.sales)}`}
                className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0 h-full hover:opacity-70">
                <span className="text-[10px] font-bold text-neutral-500 hidden xl:block">{t.sales ? brl(t.sales) : ""}</span>
                <div className="w-full max-w-8 rounded-t-lg bg-[#111]" style={{ height: `${Math.max(3, t.sales / maxSales * 100)}px` }} />
              </a>)}
            </div>
            <div className="mt-2 flex items-end gap-1 h-16 border-t pt-2">
              {trend.map(t => <a key={t.key} href={`/admin/pedidos?from=${t.key}&to=${t.key}`} title={`${t.key} ${zh ? "订单" : "pedidos"} ${t.count}`}
                className="flex-1 flex flex-col items-center justify-end min-w-0 h-full hover:opacity-70">
                <div className="w-full max-w-8 rounded-t-lg bg-neutral-300" style={{ height: `${Math.max(3, t.count / maxCount * 44)}px` }} />
                <span className="text-[10px] text-gray-400 mt-1">{t.key.slice(8)}</span>
              </a>)}
            </div>
          </>;
        })()}
      </section>
      <h2 className="mt-8 font-black">{zh ? "最近订单" : "Pedidos recentes"}</h2>
      <div className="mt-3 space-y-2">{orders.slice(0, 8).map(o => (
        <a key={o.id} href={`/admin/pedidos?q=${encodeURIComponent(o.code)}`} className="border border-neutral-200 rounded-xl px-4 py-3 flex flex-wrap gap-x-3 justify-between text-sm bg-white hover:ring-2 hover:ring-black transition">
          <span className="min-w-0 break-words"><b>{o.code}</b> · {o.customerName}{o.agentSlug ? ` · ${zh ? "代理" : "revendedor"}:${o.agentSlug}` : ""}</span>
          <span className="whitespace-nowrap">{brl(o.total)} · {o.status}</span>
        </a>))}</div>
    </div>
  );
}

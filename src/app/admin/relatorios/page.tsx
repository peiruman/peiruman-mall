import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { CHANNELS, channelLabel } from "@/lib/pricing";
import { ActionBtn } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
import { periodFinancials, PROFIT_NOTE, PROFIT_PENDING_LABEL } from "@/lib/financeReport";
import { paymentConfig } from "@/lib/payment";
import ReconcilePanel from "./ReconcilePanel";
export const dynamic = "force-dynamic";
export default async function AdminReports() {
  await requirePermission("finance"); // 服务端权限守卫：无 finance 权限不查数据、跳回看板
  // 聚合查询代替全表拉取（订单/佣金/点击量大时页面不再卡死）
  const [orders, clickGroups, commGroups, paidAgg, channelGroups, agentGroups, withdrawals, settlements, agents, dayRows, monthRows, mpCfg] = await Promise.all([
    db.order.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.linkClick.groupBy({ by: ["channel"], _count: { _all: true } }),
    db.commission.groupBy({ by: ["status"], _sum: { amount: true } }),
    db.order.aggregate({ where: { status: { in: ["paid", "shipped", "delivered"] } }, _sum: { total: true }, _count: { _all: true } }),
    db.order.groupBy({ by: ["channel"], where: { status: { in: ["paid", "shipped", "delivered"] } }, _sum: { total: true }, _count: { _all: true } }),
    db.order.groupBy({ by: ["agentSlug"], where: { status: { in: ["paid", "shipped", "delivered"] }, agentSlug: { not: null } }, _sum: { total: true }, _count: { _all: true } }),
    db.withdrawal.findMany({ include: { agent: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.settlement.findMany({ include: { agent: true }, orderBy: { period: "desc" }, take: 50 }),
    db.agentProfile.findMany({ where: { status: "approved" } }),
    periodFinancials("day", 30), periodFinancials("month", 12), paymentConfig()]);
  // 本地对账差异标记（不调 MP 也能看）：状态自相矛盾/无真实支付ID/迟到付款待退款
  const reconcileRows = orders.map(o => {
    const diffs: string[] = [];
    const paidLike = ["paid", "shipped", "delivered"].includes(o.status);
    if (paidLike && o.paymentStatus !== "paid") diffs.push("订单已付款/发货但支付状态未付");
    if (o.paymentStatus === "paid" && ["created", "cancelled"].includes(o.status)) diffs.push("支付已付但订单未确认/已取消");
    if (paidLike && !o.paymentId) diffs.push("已付款但无 paymentId");
    if (o.paymentId?.startsWith("DEMO-")) diffs.push("演示支付ID，未真实收款");
    if (o.latePaymentStatus === "refund_pending") diffs.push("迟到付款待人工退款");
    if (o.status === "refunded" && o.paymentStatus !== "refunded") diffs.push("订单已退款但支付状态未标记");
    return { id: o.id, code: o.code, date: o.createdAt.toLocaleDateString("pt-BR"),
      method: o.paymentMethod, totalText: brl(o.total), status: o.status,
      paymentStatus: o.paymentStatus, paymentId: o.paymentId, localDiffs: diffs };
  });
  const maxDaySales = Math.max(1, ...dayRows.map(r => r.sales));
  const paidCount = paidAgg._count._all;
  const byChannel = CHANNELS.map(ch => { const cg = channelGroups.find(g => (g.channel || "direct") === ch);
    return { ch, clicks: clickGroups.find(g => g.channel === ch)?._count._all || 0,
      orders: cg?._count._all || 0, sales: cg?._sum.total || 0 }; });
  const commSum = (st: string) => commGroups.find(g => g.status === st)?._sum.amount || 0;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">渠道统计与财务对账</h1>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[["总销售额（已付款）", brl(paidAgg._sum.total || 0)], ["订单数", paidCount],
          ["代理佣金待结算", brl(commSum("pending"))], ["代理佣金可提现", brl(commSum("available"))],
          ["已提现佣金", brl(commSum("withdrawn"))], ["退款冲回", brl(commSum("reversed"))],
          ["待审核提现", brl(withdrawals.filter(w => w.status === "pending").reduce((s, w) => s + w.amount, 0))],
          ["在营代理", agents.length]].map(([k, v]) => (
          <div key={k as string} className="border rounded-2xl p-4 bg-white"><div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-brand">{v}</div></div>))}
      </div>
      <section id="lucro" className="border rounded-2xl p-4 bg-white">
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <h2 className="font-black flex-1">💰 平台利润报表（按日 / 按月）</h2>
          <a href="/api/admin/finance-report?granularity=day&periods=30&format=csv" className="border rounded-full px-4 py-1.5 text-sm font-bold">⬇️ 按日 CSV（近30天）</a>
          <a href="/api/admin/finance-report?granularity=month&periods=12&format=csv" className="border rounded-full px-4 py-1.5 text-sm font-bold">⬇️ 按月 CSV（近12月）</a>
        </div>
        <p className="text-xs text-gray-400 mb-3">{PROFIT_NOTE}</p>
        <div className="flex items-end gap-1 h-24 mb-1" title="近30天销售额">
          {dayRows.map(r => <div key={r.period} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full" title={`${r.period} 销售额 ${brl(r.sales)} · 利润 ${r.profitDisplay === null ? PROFIT_PENDING_LABEL : brl(r.profitDisplay)} · ${r.orders} 单`}>
            <div className="w-full max-w-6 rounded-t bg-emerald-500" style={{ height: `${Math.max(3, r.sales / maxDaySales * 84)}px` }} />
            <span className="text-[10px] text-gray-400 mt-1">{r.period.slice(8)}</span></div>)}
        </div>
        <div className="overflow-x-auto"><table className="w-full text-sm min-w-[820px]">
          <thead><tr className="text-left text-gray-400 border-b">{["月份", "已付款订单", "销售额", "商品成本", "代理佣金", "利润", "代理销售额", "自营销售额", "退款", "成本覆盖"].map(h => <th key={h} className="py-1 pr-3">{h}</th>)}</tr></thead>
          <tbody>{[...monthRows].reverse().map(r => <tr key={r.period} className="border-b last:border-0">
            <td className="py-1 pr-3 font-bold">{r.period}</td><td className="pr-3">{r.orders}</td>
            <td className="pr-3">{brl(r.sales)}</td><td className="pr-3">{brl(r.cost)}</td>
            <td className="pr-3">{brl(r.commission)}</td>
            <td className={`pr-3 font-black ${r.profitDisplay === null ? "text-amber-700" : r.profitDisplay < 0 ? "text-red-600" : "text-emerald-700"}`}>{r.profitDisplay === null ? PROFIT_PENDING_LABEL : brl(r.profitDisplay)}</td>
            <td className="pr-3">{brl(r.agentSales)}</td><td className="pr-3">{brl(r.selfSales)}</td>
            <td className="pr-3">{r.refunds} 单 · {brl(r.refundAmount)}</td>
            <td className={r.costCoverage < 1 ? "text-amber-700 font-bold" : ""}>{(r.costCoverage * 100).toFixed(0)}%{r.costCoverage < 1 ? " ⚠️" : ""}</td>
          </tr>)}</tbody></table></div>
      </section>
      <ReconcilePanel rows={reconcileRows} configured={mpCfg.configured} mode={mpCfg.mode} />
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">渠道数据（WhatsApp / Instagram / Facebook / TikTok / Google）</h2>
        <div className="space-y-1 text-sm">{byChannel.map(c => (
          <div key={c.ch} className="flex justify-between border-b last:border-0 py-1">
            <span>{channelLabel(c.ch, true)}</span>
            <span className="text-gray-500">点击 {c.clicks} · 订单 {c.orders} · 转化 {c.clicks ? ((c.orders / c.clicks) * 100).toFixed(1) : "0.0"}% · <b className="text-brand">{brl(c.sales)}</b></span>
          </div>))}</div>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 id="agentes" className="font-black mb-2">代理销售排行</h2>
        <div className="space-y-1 text-sm">{agents.map(a => { const g = agentGroups.find(x => x.agentSlug === a.slug); return { a, sales: g?._sum.total || 0, n: g?._count._all || 0 }; }).sort((x, y) => y.sales - x.sales).map(({ a, sales, n }) => (
          <div key={a.id} className="flex justify-between border-b last:border-0 py-1">
            <span><b>{a.storeName}</b> <span className="text-gray-400">/loja/{a.slug} · {a.level}</span></span>
            <span>{n} 单 · <b className="text-brand">{brl(sales)}</b></span></div>))}
        </div>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">结算单对账</h2>
        <div className="space-y-1 text-sm">{settlements.map(st => (
          <div key={st.id} className="flex flex-wrap gap-2 justify-between border-b last:border-0 py-1 items-center">
            <span>{st.period} · {st.agent.storeName} · {st.ordersCount} 单</span>
            <span>销售额 {brl(st.salesAmount)} · 佣金 <b>{brl(st.commissionAmount)}</b> · {st.status}</span>
            {st.status !== "paid" && <ActionBtn body={{ action: "settlement.review", id: st.id, status: "paid" }} label="标记已付" />}
          </div>))}
          {settlements.length === 0 && <p className="text-gray-400">暂无结算单（代理在钱包页生成）</p>}
        </div>
      </section>
    </div>
  );
}

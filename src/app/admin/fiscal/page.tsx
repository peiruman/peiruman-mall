import { taxReport } from "@/lib/tax";
import { brl } from "@/lib/utils";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function Fiscal({ searchParams }: any) {
  await requirePermission("finance"); // 服务端权限守卫：无 finance 权限不查数据、跳回看板
  const month = searchParams?.month || new Date().toISOString().slice(0, 7);
  const r = await taxReport(month);
  return <div className="space-y-5">
    <h1 className="text-2xl font-black">🧾 税务月报 / Relatório fiscal</h1>
    <form className="flex gap-2"><input type="month" name="month" defaultValue={month} className="border rounded-xl px-3 py-2" />
      <button className="bg-brand text-white font-bold px-5 rounded-full">查询</button>
      <a href={`/api/admin/tax-report?month=${month}&format=csv`} className="border font-bold px-5 py-2 rounded-full">导出 CSV</a>
      <a href="/admin/relatorios#lucro" className="border font-bold px-5 py-2 rounded-full">💰 利润报表（按日/月）</a></form>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[["月份", r.month], ["税制", r.regime], ["税率估算", r.ratePercent + "%"], ["订单数", r.orders],
        ["销售额(毛)", brl(r.gross)], ["退款", brl(r.refunds)], ["净额", brl(r.net)], ["预估税额", brl(r.estimatedTax)],
        ["NF-e 张数", r.invoiceCount], ["NF-e 金额", brl(r.invoiceTotal)], ["其中演示发票", r.demoInvoices], ["正式发票", r.invoiceCount - r.demoInvoices]
      ].map(([k, v]) => <div key={k as string} className="border rounded-2xl p-4 bg-white">
        <div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-brand">{v}</div></div>)}
    </div>
    <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl p-4">
      税额为按后台税率（系统设置 taxRatePercent，默认6%）的估算，供会计参考；Simples Nacional 实际税率按近12月流水档位（Anexo I 约4%–9.45%），以会计 PGDAS-D 申报为准。</p>
    <section className="border rounded-2xl p-4 bg-white overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="text-left text-gray-400"><th>订单</th><th>日期</th><th>金额</th><th>方式</th><th>代理</th><th>NF-e</th></tr></thead>
      <tbody>{r.rows.slice(0, 100).map(x => <tr key={x.code} className="border-t">
        <td className="py-1 font-bold">{x.code}</td><td>{x.date}</td><td>{brl(x.total)}</td><td>{x.method}</td>
        <td>{x.agent || "官网"}</td><td>{x.invoice || "-"}{x.invoiceDemo ? "（演示）" : ""}</td></tr>)}</tbody></table>
      {r.rows.length === 0 && <p className="text-gray-400">本月暂无已付款订单</p>}</section>
  </div>;
}

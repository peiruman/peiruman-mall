import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import InvoiceManager from "@/components/InvoiceManager";
import { nfeConfig } from "@/lib/invoice";
import { promoteMatureCommissions } from "@/lib/rules";
import WithdrawalBulkList from "./WithdrawalBulkList";
import { requirePermission } from "@/lib/adminGuard";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";
export default async function AdminFinance() {
  await requirePermission("finance"); // 服务端权限守卫：无 finance 权限不查数据、跳回看板
  await promoteMatureCommissions().catch(() => {});
  const nfe = await nfeConfig();
  const [withdrawals, customerWithdrawals, commissions, frozenOrders, paidOrders, invoices, commByStatus] = await Promise.all([
    db.withdrawal.findMany({ include: { agent: { include: { user: { select: { name: true, email: true } } } } }, orderBy: { createdAt: "desc" }, take: 500 }),
    db.customerWithdrawal.findMany({ include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 500 }),
    db.commission.findMany({ include: { agent: true, order: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.order.findMany({ where: { fundsFrozen: true }, orderBy: { createdAt: "desc" } }),
    db.order.findMany({ where: { status: { in: ["paid", "shipped", "delivered"] } }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.invoice.findMany({ include: { order: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.commission.groupBy({ by: ["status"], _sum: { amount: true }, _count: { _all: true } })]);
  const commSum = (st: string) => commByStatus.find(c => c.status === st)?._sum.amount || 0;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 items-center"><h1 className="text-2xl font-black flex-1">佣金与提现审核</h1>
        <a href="/admin/relatorios#conciliacao" className="border rounded-full px-4 py-2 text-sm font-bold">🧾 收款对账（MP）</a>
        <a href="/admin/relatorios#lucro" className="border rounded-full px-4 py-2 text-sm font-bold">💰 利润报表/导出</a>
        <a href="/api/admin/nfe-export" className="border rounded-full px-4 py-2 text-sm font-bold">🧾 导出 NF-e 发票字段 CSV</a></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[["🧊 商家待结算冻结", brl(frozenOrders.reduce((s, o) => s + o.frozenAmount, 0))],
          ["🧊 代理佣金冻结", brl(commSum("frozen"))],
          ["佣金待结算", brl(commSum("pending"))],
          ["佣金可提现", brl(commSum("available"))],
          ["佣金已提现", brl(commSum("withdrawn"))],
          ["佣金已冲回（退款）", brl(commSum("reversed"))],
          ["退款追偿负余额", brl(commissions.filter(c => c.type === "recovery").reduce((s, c) => s + c.amount, 0))],
          ["冻结订单数", String(frozenOrders.length)]].map(([k, v]) => (
          <div key={k} className="border rounded-2xl p-4 bg-white"><div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-brand">{v}</div></div>))}
      </div>
      {frozenOrders.length > 0 && <section className="border border-blue-200 bg-blue-50 rounded-2xl p-4 text-sm space-y-1">
        <div className="font-bold">🧊 冻结中订单（退款申请中，完成后解冻/扣佣）</div>
        {frozenOrders.map(o => <div key={o.id} className="flex justify-between"><span>{o.code} · {o.customerName}</span><b>{brl(o.frozenAmount)}</b></div>)}
      </section>}
      <InvoiceManager orders={JSON.parse(JSON.stringify(paidOrders.map(o => ({ ...o, document: undefined, documentBlindIndex: undefined }))))} invoices={JSON.parse(JSON.stringify(invoices))} configured={nfe.configured} env={nfe.env} />
      <WithdrawalBulkList kind="agent" title="代理佣金提现申请（支持批量）"
        hint="流程：勾选待审核 → 批量批准 → 导出 Pix 打款清单 CSV 按清单打款 → 勾选批量标记已打款（自动核销佣金）。可用状态筛选/搜索定位，不用逐笔查找。"
        items={JSON.parse(JSON.stringify(withdrawals.map(w => ({ id: w.id, name: w.agent.storeName, email: w.agent.user?.email || "",
          amount: w.amount, pixKey: plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.withdrawalPixKey), pixKeyType: "", document: plainSensitive(w.agent.document, SENSITIVE_CONTEXTS.agentDocument), documentType: w.agent.documentType || "cpf",
          status: w.status, createdAt: w.createdAt }))))} />
      <WithdrawalBulkList kind="customer" title="买家钱包提现（退货退款提现到 Pix，支持批量）"
        hint="申请时已冻结扣减买家钱包余额。批量打款前务必核对清单中 Pix 收款人 CPF/CNPJ 与账户证件一致，不一致请驳回（余额自动退回买家钱包）。"
        items={JSON.parse(JSON.stringify(customerWithdrawals.map(w => ({ id: w.id, name: w.user?.name || "", email: w.email,
          amount: w.amount, pixKey: plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey), pixKeyType: w.pixKeyType, document: plainSensitive(w.document, SENSITIVE_CONTEXTS.customerWithdrawalDocument), documentType: w.documentType,
          status: w.status, createdAt: w.createdAt, rejectReason: w.rejectReason, paidAt: w.paidAt }))))} />
      <section>
        <h2 className="font-black mb-3">佣金记录（最近50条；上方汇总为全量。结算单对账见 <a className="text-brand" href="/admin/relatorios">渠道统计与财务对账</a>）</h2>
        <div className="space-y-2">{commissions.map(c => (
          <div key={c.id} className="border rounded-xl px-4 py-2 bg-white text-sm flex justify-between">
            <span>{c.agent.storeName} · 订单 {c.order.code}</span><span>{brl(c.amount)} · {c.status}</span>
          </div>))}</div>
      </section>
    </div>
  );
}

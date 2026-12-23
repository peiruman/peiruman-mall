import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import WithdrawForm from "./WithdrawForm";
import { ActionBtn } from "@/components/AdminUI";
import Link from "next/link";
import { promoteMatureCommissions } from "@/lib/rules";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";

const COMMISSION_STATUS: Record<string, [string, string]> = {
  pending: ["待结算", "A liquidar"], available: ["可提现", "Disponível"],
  frozen: ["冻结", "Congelada"], withdrawn: ["已提现", "Sacada"], reversed: ["已冲销", "Estornada"],
};
const COMMISSION_TYPE: Record<string, [string, string]> = {
  sale: ["销售佣金", "Comissão de venda"], team: ["团队佣金", "Comissão de equipe"],
  recovery: ["退款冲销", "Estorno de devolução"],
};
const WITHDRAWAL_STATUS: Record<string, [string, string]> = {
  pending: ["待审核", "Em análise"], approved: ["已批准·打款中", "Aprovado · pagando"],
  paid: ["已到账", "Pago"], rejected: ["已驳回", "Recusado"],
};
const SETTLEMENT_STATUS: Record<string, [string, string]> = {
  pending: ["待结算", "Pendente"], settled: ["已结算", "Liquidado"], paid: ["已支付", "Pago"],
};
const label = (map: Record<string, [string, string]>, key: string, zh: boolean) => map[key]?.[zh ? 0 : 1] || key;
// Pix 键脱敏：只露首尾
const maskPix = (v: string) => {
  const s = String(v || "").trim();
  if (s.length <= 5) return "***";
  return `${s.slice(0, 3)}***${s.slice(-2)}`;
};

export default async function AgentWallet() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  await promoteMatureCommissions().catch(() => {});
  const [commissions, withdrawals, settlements, orders, walletTxs, invoices, receipts] = await Promise.all([
    db.commission.findMany({ where: { agentId: agent.id }, include: { order: true }, orderBy: { createdAt: "desc" } }),
    db.withdrawal.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" } }),
    db.settlement.findMany({ where: { agentId: agent.id }, orderBy: { period: "desc" } }),
    db.order.findMany({ where: { agentSlug: agent.slug, status: { in: ["paid", "shipped", "delivered"] } } }),
    db.agentWalletTx.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.invoice.findMany({ where: { order: { agentSlug: agent.slug } }, include: { order: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.commissionReceipt.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" }, take: 30 })]);
  const sum = (st: string) => commissions.filter(c => c.status === st).reduce((s, c) => s + c.amount, 0);
  const pending = sum("pending"), available = sum("available"), frozen = sum("frozen"),
    withdrawn = sum("withdrawn"), reversed = sum("reversed");
  const expected = pending + available; // 预计收益
  const settled = available + withdrawn; // 已结算
  const pendingWithdrawals = withdrawals.filter(w => w.status === "pending" || w.status === "approved")
    .reduce((s, w) => s + w.amount, 0); // 待提现申请中
  const withdrawable = Math.max(0, available - pendingWithdrawals); // 可提现（扣待审）
  const debt = commissions.filter(c => c.type === "recovery").reduce((s, c) => s + c.amount, 0);
  // 对账汇总
  const salesTotal = orders.reduce((s, o) => s + o.total, 0);
  const commissionTotal = commissions.filter(c => c.status !== "reversed").reduce((s, c) => s + c.amount, 0); // 佣金总额（非冲销，含退款冲销负额）
  const recoveryTotal = debt; // 退款冲销合计（recovery 类型，通常为负）
  const cards: [string, number, string][] = [
    [zh ? "预计收益" : "Ganho previsto", expected, zh ? "待结算 + 可提现余额" : "A liquidar + disponível"],
    [zh ? "待结算" : "A liquidar", pending, zh ? "签收+7天后可提现" : "Libera 7 dias após a entrega"],
    [zh ? "已结算" : "Liquidado", settled, zh ? "可提现余额 + 已提现" : "Disponível + já sacado"],
    [zh ? "可提现" : "Disponível p/ saque", withdrawable, zh ? "已扣待审提现申请" : "Líquido de saques em análise"],
    [zh ? "冻结中" : "Congelado", frozen, zh ? "顾客退款申请处理中" : "Devolução em análise"],
    [zh ? "已提现" : "Já sacado", withdrawn, zh ? "累计提现到 Pix" : "Total sacado via Pix"],
  ];
  const reconcile: [string, number][] = [
    [zh ? "累计销售额" : "Vendas acumuladas", salesTotal],
    [zh ? "佣金总额（非冲销）" : "Comissões (sem estornadas)", commissionTotal],
    [zh ? "退款冲销合计" : "Estornos de devolução", recoveryTotal],
    [zh ? "已冲销佣金" : "Comissões estornadas", reversed],
    [zh ? "已提现" : "Já sacado", withdrawn],
    [zh ? "待提现申请中" : "Saques em análise", pendingWithdrawals],
  ];
  const date = (d: Date) => new Date(d).toLocaleDateString(zh ? "zh-CN" : "pt-BR", { timeZone: "America/Sao_Paulo" });
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 text-2xl font-black">{zh ? "收益与结算" : "Ganhos e liquidação"}</h1>
        {user!.role === "agent"
          ? <a href="/api/agent/export?type=commissions" download className="border-2 border-black font-black px-5 py-2.5 rounded-full text-sm hover:bg-black hover:text-white transition">{zh ? "导出佣金 CSV" : "Exportar comissões (CSV)"}</a>
          : <span className="border-2 border-gray-300 text-gray-400 font-black px-5 py-2.5 rounded-full text-sm" title={zh ? "管理员预览只读，导出已禁用" : "Visualização somente leitura"}>{zh ? "导出佣金 CSV（预览禁用）" : "Exportar comissões (CSV)"}</span>}
      </div>

      <section aria-label={zh ? "收益概览" : "Resumo de ganhos"} className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        {cards.map(([k, v, note], i) => (
          <div key={k} className={`min-w-0 rounded-2xl border p-4 ${i === 3 ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-200 bg-white"}`}>
            <div className={`truncate text-xs font-bold ${i === 3 ? "text-[#c9a86a]" : "text-neutral-400"}`}>{k}</div>
            <div className={`mt-1 truncate text-xl font-black ${i === 3 ? "text-[#e6cf9e]" : "text-black"}`}>{brl(v)}</div>
            <div className={`mt-0.5 text-[11px] leading-snug ${i === 3 ? "text-white/50" : "text-neutral-400"}`}>{note}</div>
          </div>
        ))}
      </section>

      {debt < 0 && <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-sm font-bold">
        {zh ? `退款冲销负余额 ${brl(debt)}：佣金已提现后退款产生，后续佣金将先抵扣，抵清前不可提现。` : `Saldo negativo por estorno de devolução: ${brl(debt)}. Novas comissões compensam primeiro.`}</div>}
      {frozen > 0 && <div className="bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-2xl px-4 py-3 text-sm">
        {zh ? `有 ${brl(frozen)} 佣金因顾客退款申请被冻结，退款完成自动扣除，申请驳回/撤销后解冻。` : `Comissão congelada por devolução em análise: ${brl(frozen)}`}</div>}

      <WithdrawForm pixKey={agent.pixKey || ""} zh={zh} />

      {/* 对账汇总 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h2 className="font-black">{zh ? "对账汇总" : "Resumo de conciliação"}</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3">
          {reconcile.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <div className="truncate text-xs font-bold text-neutral-400">{k}</div>
              <div className={`mt-1 truncate text-lg font-black ${v < 0 ? "text-red-600" : "text-black"}`}>{brl(v)}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-2xl bg-neutral-50 px-4 py-3 text-[13px] leading-relaxed text-neutral-600">
          <span className="font-black text-black">{zh ? "勾稽关系：" : "Conciliação: "}</span>
          {zh
            ? <>佣金总额（非冲销）{brl(commissionTotal)} = 待结算 {brl(pending)} + 可提现余额 {brl(available)} + 冻结 {brl(frozen)} + 已提现 {brl(withdrawn)}；预计收益 {brl(expected)} = 待结算 + 可提现余额；可提现 {brl(withdrawable)} = 可提现余额 − 待提现申请中 {brl(pendingWithdrawals)}。退款冲销（{brl(recoveryTotal)}）已包含在佣金总额内单独列示；已冲销佣金（{brl(reversed)}）不计入佣金总额。</>
            : <>Comissões (sem estornadas) {brl(commissionTotal)} = a liquidar {brl(pending)} + disponível {brl(available)} + congelado {brl(frozen)} + sacado {brl(withdrawn)}; ganho previsto {brl(expected)} = a liquidar + disponível; disponível p/ saque {brl(withdrawable)} = disponível − saques em análise {brl(pendingWithdrawals)}. Estornos de devolução ({brl(recoveryTotal)}) já estão incluídos no total; comissões estornadas ({brl(reversed)}) ficam fora.</>}
        </div>
      </section>

      {/* 结算明细 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap gap-3 items-center"><h2 className="font-black flex-1">{zh ? "利润报表" : "Relatório de lucro"}</h2>
          <Link href="/agent/relatorios" className="border rounded-full px-3 py-1 text-sm font-bold">{zh ? "完整数据报表" : "Relatórios completos"}</Link>
          <ActionBtn url="/api/agent" body={{ action: "settlement.generate" }} label={zh ? "生成本月结算单" : "Gerar fechamento do mês"} /></div>
        <div className="grid grid-cols-3 gap-3 mt-4 text-sm">
          <div className="min-w-0"><span className="text-xs font-bold text-neutral-400">{zh ? "累计销售额" : "Vendas"}</span><div className="mt-1 truncate font-black">{brl(salesTotal)}</div></div>
          <div className="min-w-0"><span className="text-xs font-bold text-neutral-400">{zh ? "销售佣金" : "Comissão de vendas"}</span><div className="mt-1 truncate font-black">{brl(commissions.filter(c => c.type === "sale" && c.status !== "reversed").reduce((s, c) => s + c.amount, 0))}</div></div>
          <div className="min-w-0"><span className="text-xs font-bold text-neutral-400">{zh ? "团队佣金" : "Comissão de equipe"}</span><div className="mt-1 truncate font-black">{brl(commissions.filter(c => c.type === "team" && c.status !== "reversed").reduce((s, c) => s + c.amount, 0))}</div></div>
        </div>
        <h3 className="font-bold mt-5 mb-1">{zh ? "结算明细（月度结算单）" : "Fechamentos mensais"}</h3>
        <div className="divide-y divide-neutral-100">
          {settlements.map(st => <div key={st.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm py-2.5">
            <span className="font-bold">{st.period} · {st.ordersCount} {zh ? "单" : "pedidos"}</span>
            <span className="text-neutral-600">{zh ? "销售额" : "Vendas"} {brl(st.salesAmount)} · {zh ? "佣金" : "Comissão"} <b className="text-black">{brl(st.commissionAmount)}</b> · <span className="font-bold text-[#a8894f]">{label(SETTLEMENT_STATUS, st.status, zh)}</span></span></div>)}
        </div>
        {settlements.length === 0 && <p className="text-neutral-400 text-sm py-2">{zh ? "暂无结算单" : "Sem fechamentos"}</p>}
      </section>

      {/* 提现记录（Pix 脱敏） */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h2 className="font-black">{zh ? "提现记录" : "Saques"}</h2>
        <div className="mt-1 divide-y divide-neutral-100">
          {withdrawals.map(w => <div key={w.id} className="flex items-center gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-black">{brl(w.amount)}</div>
              <div className="truncate text-xs text-neutral-400">Pix {maskPix(plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.withdrawalPixKey))} · {date(w.createdAt)}</div>
            </div>
            <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-bold text-neutral-700">{label(WITHDRAWAL_STATUS, w.status, zh)}</span>
          </div>)}
        </div>
        {withdrawals.length === 0 && <p className="text-neutral-400 text-sm py-2">{zh ? "暂无提现记录" : "Sem saques."}</p>}
      </section>

      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h2 className="font-black">{zh ? "发票与佣金凭证" : "Notas fiscais e RPA"}</h2>
        <div className="mt-1 divide-y divide-neutral-100">
          {invoices.map(i => <div key={i.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-3 text-sm">
            <span className="min-w-0 break-words">NF-e {i.number}{i.demo ? (zh ? "（演示）" : " (demo)") : ""} · {zh ? "订单" : "Pedido"} {i.order.code} · {i.issuerType === "agent" ? (zh ? "代理CNPJ开票" : "Emitida pelo revendedor") : (zh ? "总部开票" : "Emitida pela central")}</span>
            <span className="shrink-0"><b>{brl(i.amount)}</b> · {i.status}</span></div>)}
          {receipts.map(r => <div key={r.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-3 text-sm">
            <span className="min-w-0 break-words">RPA {zh ? "佣金凭证" : "Comissão"} · {r.period} · {r.note}</span>
            <span className="shrink-0"><b>{brl(r.amount)}</b> · {r.status}</span></div>)}
        </div>
        {invoices.length === 0 && receipts.length === 0 && <p className="text-neutral-400 text-sm py-2">{zh ? "暂无发票/凭证，出单开票后显示" : "Sem notas ainda."}</p>}
      </section>

      {/* 佣金明细 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h2 className="font-black">{zh ? "佣金明细" : "Comissões"}</h2>
        <div className="mt-1 divide-y divide-neutral-100">
          {commissions.map(c => <div key={c.id} className="flex items-center gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{label(COMMISSION_TYPE, c.type, zh)}</div>
              <div className="truncate text-xs text-neutral-400">{zh ? "订单" : "Pedido"} {c.order.code} · {date(c.createdAt)}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`font-black ${c.amount < 0 ? "text-red-600" : ""}`}>{brl(c.amount)}</div>
              <div className="text-xs font-bold text-[#a8894f]">{label(COMMISSION_STATUS, c.status, zh)}</div>
            </div>
          </div>)}
        </div>
        {commissions.length === 0 && <p className="text-neutral-400 text-sm py-2">{zh ? "暂无佣金，出单后自动入账" : "Sem comissões ainda."}</p>}
      </section>

      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <h2 className="font-black">{zh ? "钱包流水（冻结/解冻/退款扣佣）" : "Extrato da carteira"}</h2>
        <div className="mt-1 divide-y divide-neutral-100">
          {walletTxs.map(tx => <div key={tx.id} className="flex items-center gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{tx.note || tx.type}</div>
              <div className="truncate text-xs text-neutral-400">{tx.ref} · {date(tx.createdAt)}</div>
            </div>
            <span className={`shrink-0 font-black ${tx.amount < 0 ? "text-red-600" : "text-emerald-700"}`}>{brl(tx.amount)}</span>
          </div>)}
        </div>
        {walletTxs.length === 0 && <p className="text-neutral-400 text-sm py-2">{zh ? "暂无流水" : "Sem movimentações"}</p>}
      </section>
    </div>
  );
}

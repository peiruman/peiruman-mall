import Link from "next/link";
import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { returnStatusLabel } from "@/lib/inventory";
import { RETURN_REASONS, reasonLabel, typeLabel } from "@/lib/returns";
import { ReturnActions } from "@/components/InventoryUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// 退货售后：原因标注 + 仅退款/退货退款分开筛选统计 + 退款确认弹窗
export default async function AdminReturns({ searchParams }: { searchParams: any }) {
  await requirePermission("support"); // 服务端权限守卫：无 support 权限不查数据、跳回看板
  const returns = await db.returnRequest.findMany({
    include: { order: { include: { commissions: { select: { amount: true, status: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  const pending = returns.filter(r => r.status === "requested").length;
  const byType = (t: string) => returns.filter(r => r.returnType === t);
  const sum = (list: any[]) => list.reduce((s, r) => s + r.refundAmount, 0);
  const refunded = returns.filter(r => r.status === "refunded");
  let shown = returns;
  if (searchParams.status) shown = shown.filter(r => r.status === searchParams.status);
  if (searchParams.type) shown = shown.filter(r => r.returnType === searchParams.type);
  if (searchParams.reason) shown = shown.filter(r => r.reasonCode === searchParams.reason);
  const qs = (patch: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const cur: Record<string, any> = { status: searchParams.status, type: searchParams.type, reason: searchParams.reason, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) sp.set(k, v);
    const s = sp.toString();
    return `/admin/devolucoes${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full border text-sm whitespace-nowrap bg-white ${active ? "border-brand bg-brand text-white font-bold" : ""}`;
  const stat = (label: string, value: string, sub: string, href: string) => (
    <Link href={href} className="pm-stat block hover:shadow-md transition">
      <div className="k">{label}</div><div className="v">{value}</div><div className="text-xs text-gray-500">{sub}</div>
    </Link>);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black">退货售后 {pending > 0 && <span className="text-sm bg-red-600 text-white rounded-full px-2 py-0.5 align-middle">{pending} 待审核</span>}</h1>
      <p className="text-sm text-gray-500">CDC 第49条：签收后7天内无理由退货，寄回运费商家承担。仅退款审核后直接退款；退货退款走寄回→质检→退款。退款自动扣佣金（含团队，已提现记负余额）。</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {stat("全部退货单", String(returns.length), `退款总额 ${brl(sum(returns))}`, qs({ type: undefined, reason: undefined, status: undefined }))}
        {stat("💸 仅退款", String(byType("refund_only").length), brl(sum(byType("refund_only"))), qs({ type: "refund_only" }))}
        {stat("↩️ 退货退款", String(byType("return_refund").length), brl(sum(byType("return_refund"))), qs({ type: "return_refund" }))}
        {stat("✅ 已退款", String(refunded.length), `${brl(sum(refunded))} · 扣佣 ${brl(refunded.reduce((s, r) => s + r.commissionDeducted, 0))}`, qs({ status: "refunded" }))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 items-center">
        <span className="text-xs font-bold text-gray-400 whitespace-nowrap">类型</span>
        <Link href={qs({ type: undefined })} className={chip(!searchParams.type)}>全部</Link>
        <Link href={qs({ type: "refund_only" })} className={chip(searchParams.type === "refund_only")}>💸 仅退款</Link>
        <Link href={qs({ type: "return_refund" })} className={chip(searchParams.type === "return_refund")}>↩️ 退货退款</Link>
        <span className="text-xs font-bold text-gray-400 whitespace-nowrap ml-2">原因</span>
        <Link href={qs({ reason: undefined })} className={chip(!searchParams.reason)}>全部</Link>
        {RETURN_REASONS.map(r => {
          const n = returns.filter(x => x.reasonCode === r.code).length;
          return <Link key={r.code} href={qs({ reason: r.code })} className={chip(searchParams.reason === r.code)}>{r.zh}{n ? ` (${n})` : ""}</Link>;
        })}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 items-center">
        <span className="text-xs font-bold text-gray-400 whitespace-nowrap">状态</span>
        <Link href={qs({ status: undefined })} className={chip(!searchParams.status)}>全部</Link>
        {["requested", "approved", "returning", "received", "qc_passed", "qc_failed", "refunded", "rejected", "cancelled"].map(st => (
          <Link key={st} href={qs({ status: st })} className={chip(searchParams.status === st)}>{returnStatusLabel(st, true)}</Link>))}
      </div>
      {shown.length === 0 && <p className="text-gray-400 text-sm">暂无符合条件的退货单</p>}
      {shown.map(r => {
        const commTotal = r.order.commissions.filter(c => c.amount > 0).reduce((s, c) => s + c.amount, 0);
        const ratio = r.order.subtotal > 0 ? Math.min(1, r.refundAmount / r.order.subtotal) : 1;
        const commEstimate = Math.round(commTotal * ratio * 100) / 100;
        return (
        <div key={r.id} className="border rounded-2xl p-4 bg-white text-sm">
          <div className="flex justify-between flex-wrap gap-2">
            <b>{r.code}</b>
            <span className="flex gap-1.5 flex-wrap">
              <span className={`font-bold px-2 py-0.5 rounded-full text-xs ${r.returnType === "refund_only" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}`}>
                {r.returnType === "refund_only" ? "💸" : "↩️"} {typeLabel(r.returnType, true)}</span>
              <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full text-xs">{reasonLabel(r.reasonCode, true)}</span>
              <span className="bg-cream text-brand font-bold px-2 py-0.5 rounded-full text-xs">{returnStatusLabel(r.status, true, r.returnType)}</span>
            </span></div>
          <div className="text-gray-600 mt-1">
            订单 {r.order.code} · {r.customerEmail}{r.agentSlug ? ` · 代理店 ${r.agentSlug}` : " · 官网订单"} · {new Date(r.createdAt).toLocaleString("zh-CN")}
            {r.order.deliveredAt && <> · 签收 {new Date(r.order.deliveredAt).toLocaleDateString("zh-CN")} · 退货截止 {new Date(new Date(r.order.deliveredAt).getTime() + 7 * 864e5).toLocaleDateString("zh-CN")}</>}</div>
          <div className="mt-1">{JSON.parse(r.itemsJson || "[]").map((i: any, j: number) => (
            <div key={j}>{i.qty}x {i.name}{i.variantName ? `（${i.variantName}）` : ""} · {brl(i.unitPrice * i.qty)}</div>))}</div>
          <div className="mt-1">退款 <b>{brl(r.refundAmount)}</b> · {r.refundMethod === "wallet" ? "入顾客钱包" : `原路退回（${r.order.paymentMethod}）`}
            {r.reason && <> · 说明：{r.reason}</>}{r.returnType !== "refund_only" && r.trackingCode && <> · 寄回单号：{r.trackingCode}</>}
            {r.returnType !== "refund_only" && r.qcNote && <> · 质检：{r.qcNote}</>}{r.rejectReason && <> · 驳回：{r.rejectReason}</>}
            {r.restocked && <> · ✅ 已自动入库</>}{r.noRestock && <> · 🎁 永久发放/不回库{r.noRestockReason ? `（${r.noRestockReason}）` : ""}</>}
            {r.fundsFrozen && <> · 🧊 资金冻结 {brl(r.frozenAmount)}</>}
            {r.status === "refunded" && r.refundedAt && <> · 退款时间 {new Date(r.refundedAt).toLocaleString("zh-CN")}</>}
            {(r.mpRefundId || r.commissionDeducted > 0) && <details className="text-xs text-gray-400 mt-1">
              <summary className="cursor-pointer select-none">详情（一般不用看）</summary>
              {r.mpRefundId && <div>Mercado Pago 退款ID：{r.mpRefundId}</div>}
              {r.commissionDeducted > 0 && <div>扣回佣金：{brl(r.commissionDeducted)}</div>}
            </details>}</div>
          <ReturnActions r={JSON.parse(JSON.stringify({ ...r, commissionEstimate: commEstimate }))} />
        </div>);
      })}
    </div>
  );
}

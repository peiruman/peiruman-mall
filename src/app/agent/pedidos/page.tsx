import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import OrderManager from "@/components/OrderManager";
export const dynamic = "force-dynamic";
export default async function AgentOrders({ searchParams }: { searchParams: any }) {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [orders, notifications, returns] = await Promise.all([
    // 白名单下发：代理不发货，只给履约/对账字段。绝不下发 document(CPF/CNPJ)、addressJson、
    // customerEmail/Phone、paymentId、giftCardCode、buyerIp、deviceId、paymentAccountHash、
    // clientRequestId/requestHash、riskFlags、invoiceKey 等敏感/内部字段。
    db.order.findMany({ where: { agentSlug: agent.slug, deletedAt: null }, orderBy: { createdAt: "desc" },
      select: { id: true, code: true, agentSlug: true, customerName: true, subtotal: true, freight: true,
        discount: true, total: true, paymentMethod: true, installments: true, paymentStatus: true,
        status: true, trackingCode: true, carrier: true, trackingUrl: true, shippedAt: true,
        deliveredAt: true, labelPrintedAt: true, couponCode: true, channel: true,
        latePaymentStatus: true, createdAt: true,
        items: { select: { id: true, name: true, color: true, size: true, variantName: true, skuCode: true, qty: true, unitPrice: true } },
        trackingEvents: { orderBy: { eventAt: "desc" }, select: { id: true, status: true, titlePt: true, titleZh: true, location: true, source: true, eventAt: true } },
        invoices: { select: { id: true, status: true, number: true, demo: true, issuedAt: true, cancelledAt: true, correctionNote: true }, orderBy: { createdAt: "desc" } },
        returns: { select: { id: true, status: true } } } }),
    db.notification.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, read: true, titleZh: true, titlePt: true, bodyZh: true, bodyPt: true, createdAt: true } }),
    db.returnRequest.findMany({ where: { agentSlug: agent.slug, ...(searchParams.returnStatus ? { status: searchParams.returnStatus } : {}) },
      select: { id: true, code: true, refundAmount: true, status: true, order: { select: { code: true } } },
      orderBy: { createdAt: "desc" }, take: 10 })]);
  const statusMap: any = { created: zh ? "待付款" : "Aguardando pagamento", paid: zh ? "已付款·待发货" : "Pago", shipped: zh ? "总部已发货" : "Enviado", delivered: zh ? "已送达" : "Entregue", cancelled: zh ? "已取消" : "Cancelado", refunded: zh ? "已退款" : "Reembolsado" };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black flex-1">{zh ? "代发订单（总部发货）" : "Pedidos (envio pela central)"}</h1>
        {user!.role === "agent"
          ? <a href="/api/agent/export?type=orders" download className="border-2 border-black font-black px-5 py-2.5 rounded-full text-sm hover:bg-black hover:text-white transition">⬇️ {zh ? "导出订单 CSV" : "Exportar pedidos (CSV)"}</a>
          : <span className="border-2 border-gray-300 text-gray-400 font-black px-5 py-2.5 rounded-full text-sm" title={zh ? "管理员预览只读，导出已禁用" : "Visualização somente leitura"}>⬇️ {zh ? "导出订单 CSV（预览禁用）" : "Exportar pedidos (CSV)"}</span>}
      </div>
      {notifications.length > 0 && <section className="border rounded-2xl p-4 bg-cream/60 text-sm space-y-1">
        <div className="font-bold">🔔 {zh ? "通知（含退货同步）" : "Notificações (incl. devoluções)"}</div>
        {notifications.map(n => <div key={n.id} className={n.read ? "text-gray-500" : "font-semibold"}>
          {zh ? n.titleZh : n.titlePt} <span className="text-gray-400 font-normal">{zh ? n.bodyZh : n.bodyPt} · {new Date(n.createdAt).toLocaleDateString()}</span></div>)}
      </section>}
      {returns.length > 0 && <section className="border rounded-2xl p-4 bg-white text-sm space-y-1">
        <div className="font-bold">↩️ {zh ? "本店退货" : "Devoluções da minha loja"}</div>
        {returns.map(r => <div key={r.id}>{r.code} · {zh ? "订单" : "Pedido"} {r.order.code} · {brl(r.refundAmount)} · {r.status}</div>)}
      </section>}
      <OrderManager orders={JSON.parse(JSON.stringify(orders))} zh={zh} readOnly initial={{ status: searchParams.status, from: searchParams.from, to: searchParams.to }} />
    </div>
  );
}

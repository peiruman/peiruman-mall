import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { ActionBtn } from "@/components/AdminUI";
import AdminAgentReview from "@/components/AdminAgentReview";
import { maskDocument, applicationState, APPLICATION_STATES, IDENTITY_STATUS_LABELS, FACE_STATUS_LABELS, labelOf } from "@/lib/agentApplication";
import { AgentBulkBar } from "@/components/BulkUI";
import AdminAgentCreate from "@/components/AdminAgentCreate";
import AgentAdminTools from "@/components/AgentAdminTools";
import { mainDomain } from "@/lib/subdomain";
import { requirePermission } from "@/lib/adminGuard";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";
export default async function AdminAgents({ searchParams }: { searchParams: any }) {
  await requirePermission("agents"); // 服务端权限守卫：无 agents 权限不查数据、跳回看板
  const allAgentsRaw = await db.agentProfile.findMany({ include: { user: true, listings: true, commissions: true, identityDocument: { select: { id: true, mimeType: true, backMime: true, cartaoCnpjMime: true, contratoSocialMime: true, selfieMime: true } }, channels: true }, orderBy: { createdAt: "desc" } });
  // 证件/Pix 解密后供有权限管理员查看/搜索，盲索引不下发
  const allAgents = allAgentsRaw.map(a => ({ ...a,
    document: plainSensitive(a.document, SENSITIVE_CONTEXTS.agentDocument) || null,
    pixKey: plainSensitive(a.pixKey, SENSITIVE_CONTEXTS.agentPixKey) || null,
    pendingPixKey: plainSensitive(a.pendingPixKey, SENSITIVE_CONTEXTS.agentPixKey) || null,
    documentBlindIndex: undefined, pixKeyBlindIndex: undefined, pendingPixKeyBlindIndex: undefined,
    user: a.user ? { ...a.user, document: plainSensitive((a.user as any).document, SENSITIVE_CONTEXTS.userDocument) || null, documentBlindIndex: undefined } : a.user }));
  const agents = allAgents.filter(a => (!searchParams.status || a.status === searchParams.status)
    && (!searchParams.identity || a.identityStatus === searchParams.identity)
    && (!searchParams.face || a.faceStatus === searchParams.face)
    && (!searchParams.q || [a.storeName, a.slug, a.document || "", a.user?.email || ""].some((v) => v.toLowerCase().includes(String(searchParams.q).toLowerCase()))));
  // 业绩汇总：已付款订单（paid/shipped/delivered，不含取消/退款）的销售额与单数，累计 + 本月
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const paidWhere = { agentSlug: { not: null }, status: { in: ["paid", "shipped", "delivered"] } };
  const [perfAll, perfMonth] = await Promise.all([
    db.order.groupBy({ by: ["agentSlug"], where: paidWhere, _sum: { total: true }, _count: { _all: true } }),
    db.order.groupBy({ by: ["agentSlug"], where: { ...paidWhere, createdAt: { gte: monthStart } }, _sum: { total: true }, _count: { _all: true } }),
  ]);
  const perfOf = (rows: typeof perfAll, slug: string) => {
    const r = rows.find(x => x.agentSlug === slug);
    return { sales: r?._sum.total || 0, orders: r?._count._all || 0 };
  };
  const commOf = (a: (typeof allAgents)[number], status: string) =>
    a.commissions.filter(c => c.status === status).reduce((s, c) => s + c.amount, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-black">代理 / 实名 / 独立域名审核</h1><p className="text-sm text-gray-500 mt-1">顺序：先审 CPF/CNPJ 实名 → 再开通代理 → 最后审独立域名与 HTTPS。未实名不能铺货、公开店铺或提现。</p></div><a href="/api/admin/export?type=agents" download title="导出最新5000个代理 CSV（证件号只留后4位，不含Pix键）" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100 shrink-0">导出CSV</a></div>
      <AdminAgentCreate />
      {agents.length > 0 && <AgentBulkBar agents={JSON.parse(JSON.stringify(agents.map(a => ({ id: a.id, storeName: a.storeName, identityStatus: a.identityStatus, status: a.status }))))} />}
      {agents.length === 0 && <p className="text-gray-400">暂无代理</p>}
      <div className="pm-b1-list">
        <div className="pm-b1-list-head"><span className="flex-1">代理 Revendedor</span><span>等级/佣金 Nível/Comissão</span><span>业绩 Vendas</span><span>状态 Status</span></div>
      {agents.map(a => (
        <div key={a.id} className="border rounded-2xl p-4 bg-white text-sm space-y-2">
          <div className="flex flex-wrap gap-2 items-center">
            <b>{a.storeName}</b>
            <a href={`/loja/${a.slug}`} target="_blank" rel="noreferrer" className="text-blue-700 underline" title="打开代理店铺">/loja/{a.slug} ↗</a>
            {a.subdomain && <a href={`https://${a.subdomain}.${mainDomain()}`} target="_blank" rel="noreferrer" className="text-blue-700 underline" title="三级域名店铺">{a.subdomain}.{mainDomain()} ↗</a>}
            {a.customDomain && a.domainStatus === "approved" && <a href={`https://${a.customDomain}`} target="_blank" rel="noreferrer" className="text-blue-700 underline" title="自有域名店铺">{a.customDomain} ↗</a>}
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${a.status === "approved" ? "bg-green-100 text-green-700" : a.status === "pending" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-600"}`}>{a.status === "approved" ? "已开通" : a.status === "pending" ? "待审核" : "已停用/拒绝"}</span>
            {a.penaltyStatus && a.penaltyStatus !== "none" &&
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white">{a.penaltyStatus}{a.penaltyNote ? ` · ${a.penaltyNote}` : ""}</span>}
            <span className="text-gray-500">{a.level} · 佣金 {(a.commissionRate * 100).toFixed(1)}% · 铺货 {a.listings.length} 款</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 bg-cream/60 rounded-xl px-3 py-2 text-xs">
            <span>累计销售额 <b>{brl(perfOf(perfAll, a.slug).sales)}</b> · {perfOf(perfAll, a.slug).orders} 单</span>
            <span>本月 <b>{brl(perfOf(perfMonth, a.slug).sales)}</b> · {perfOf(perfMonth, a.slug).orders} 单</span>
            <span>佣金累计 <b>{brl(a.commissions.reduce((s, c) => s + c.amount, 0))}</b></span>
            <span className="text-gray-500">待结算 {brl(commOf(a, "pending"))} · 可提现 {brl(commOf(a, "available"))} · 冻结 {brl(commOf(a, "frozen"))} · 已提现 {brl(commOf(a, "withdrawn"))}</span>
            <a href={`/admin/pedidos?source=agent&q=${encodeURIComponent(a.slug)}`} className="text-blue-700 underline">查看该代理订单 →</a>
          </div>
          <div className="text-gray-500 text-xs">{a.user.name} · {a.user.email} · {a.documentType?.toUpperCase() || "CPF/CNPJ"} {maskDocument(a.documentType, a.document)} · 申请 {APPLICATION_STATES[applicationState(a)].zh} · 实名 {labelOf(IDENTITY_STATUS_LABELS, a.identityStatus, true)} · 域名 {a.customDomain || "-"} ({a.domainStatus}/HTTPS {a.sslStatus}) · 推广账号 {a.channels.length}/5 · Pix {a.pixKey || "-"}{a.pendingPixKey ? ` · 待审核新Pix ${a.pendingPixKey}` : ""} · 协议 {a.agreementVersion || "未确认"} · 人脸 {labelOf(FACE_STATUS_LABELS, a.faceStatus || "none", true)}{a.faceScore != null ? `(${a.faceScore}分)` : ""}</div>
          <AdminAgentReview agent={JSON.parse(JSON.stringify(a))} />
          <AgentAdminTools agent={JSON.parse(JSON.stringify({ id: a.id, storeName: a.storeName, level: a.level, commissionRate: a.commissionRate, penaltyStatus: a.penaltyStatus, penaltyNote: a.penaltyNote }))} />
          <div className="flex gap-2 flex-wrap">
            {a.status === "pending" && <ActionBtn body={{ action: "agent.review", id: a.id, status: "approved" }} label="审核通过" className="text-sm bg-brand text-white rounded-full px-3 py-1" />}
            {a.status === "pending" && <ActionBtn body={{ action: "agent.review", id: a.id, status: "rejected" }} label="拒绝" confirmText={`确认拒绝代理 ${a.storeName} 的申请？`} />}
            {a.status === "approved" && <ActionBtn body={{ action: "agent.review", id: a.id, status: "rejected" }} label="停用代理" confirmText={`确认停用代理 ${a.storeName}？停用后店铺下线、不能铺货，之后可重新启用。`} className="text-sm border border-red-300 text-red-600 rounded-full px-3 py-1 bg-white" />}
            {a.status === "rejected" && <ActionBtn body={{ action: "agent.review", id: a.id, status: "approved" }} label="重新启用" confirmText={`确认重新启用代理 ${a.storeName}？（须实名已通过）`} className="text-sm bg-brand text-white rounded-full px-3 py-1" />}
            <ActionBtn body={{ action: "agent.review", id: a.id, status: a.status, level: "silver", commissionRate: 0.18 }} label="升银级18%" />
            <ActionBtn body={{ action: "agent.review", id: a.id, status: a.status, level: "gold", commissionRate: 0.25 }} label="升金级25%" />
            {a.pendingPixKey && <><ActionBtn body={{ action: "agent.pixKey.review", id: a.id, status: "approved" }} label="通过新Pix键" className="text-sm bg-brand text-white rounded-full px-3 py-1" />
            <ActionBtn body={{ action: "agent.pixKey.review", id: a.id, status: "rejected" }} label="驳回新Pix键" /></>}
          </div>
        </div>))}
      </div>
    </div>
  );
}

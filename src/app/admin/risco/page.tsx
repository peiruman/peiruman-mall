import { db } from "@/lib/db";
import { ActionBtn } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function Risk() {
  await requirePermission("system"); // 服务端权限守卫：无 system 权限不查数据、跳回看板
  const [events, agents, outbox] = await Promise.all([
    db.riskEvent.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.agentProfile.findMany({ orderBy: { riskScore: "desc" }, take: 30 }),
    db.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 20,
      // 字段白名单：不取 bodyHtml/bodyText；demoLink 仅 system 权限本页可见（SMTP 未配置演示模式）
      select: { id: true, toEmail: true, subject: true, purpose: true, status: true, error: true, demoLink: true, createdAt: true } })]);
  return <div className="space-y-5">
    <h1 className="text-2xl font-black">🚨 风控与处罚 / Risco e penalidades</h1>
    <section className="border rounded-2xl p-4 bg-white"><h2 className="font-black mb-2">代理风险排行</h2>
      {agents.map(a => <div key={a.id} className="flex flex-wrap gap-2 items-center justify-between border-b last:border-0 py-2 text-sm">
        <span><b>{a.storeName}</b> /loja/{a.slug} · 风险分 {a.riskScore} · 处罚 {a.penaltyStatus}{a.penaltyNote ? `（${a.penaltyNote}）` : ""}</span>
        <span className="flex gap-1">
          <ActionBtn body={{ action: "risk.penalize", agentId: a.id, penalty: "warn", reason: "风险警告" }} label="警告" />
          <ActionBtn body={{ action: "risk.penalize", agentId: a.id, penalty: "freeze", reason: "刷单嫌疑冻结" }} label="冻结" confirmText="确认冻结该代理？" />
          <ActionBtn body={{ action: "risk.penalize", agentId: a.id, penalty: "ban", reason: "严重违规封禁" }} label="封禁" confirmText="确认封禁该代理？" />
          <ActionBtn body={{ action: "risk.penalize", agentId: a.id, penalty: "unfreeze", reason: "解除处罚" }} label="解冻" />
        </span></div>)}
      <p className="text-xs text-gray-400 mt-2">处罚操作通过 API risk.penalize（warn/freeze/ban/unfreeze）；冻结/封禁后代理店铺下单被拦截。</p>
    </section>
    <section className="border rounded-2xl p-4 bg-white"><h2 className="font-black mb-2">风险事件（自购/同设备/同IP/同支付账号）</h2>
      {events.map(e => <div key={e.id} className="flex justify-between border-b last:border-0 py-1 text-sm">
        <span>{e.type} · {e.agentSlug || "-"} · {e.orderCode || "-"} · 分{e.score}</span><span className="text-gray-400">{e.status} {e.detail}</span></div>)}
      {events.length === 0 && <p className="text-gray-400">暂无风险事件</p>}</section>
    <section className="border rounded-2xl p-4 bg-white"><h2 className="font-black mb-2">邮件发件箱（发送状态/失败原因在此查，SMTP 未配置时演示链接也在此）</h2>
      {outbox.map(m => <div key={m.id} className="border-b last:border-0 py-1 text-sm">
        <b>{m.toEmail}</b> · {m.purpose} · <b className={m.status === "failed" ? "text-red-600" : m.status === "sent" ? "text-green-700" : ""}>{m.status}</b> · {new Date(m.createdAt).toLocaleString("zh-CN")} {m.error && <span className="text-red-600 break-all">错误：{m.error}</span>} {m.demoLink && <a className="text-brand underline break-all" href={m.demoLink}>{m.demoLink}</a>}</div>)}
      {outbox.length === 0 && <p className="text-gray-400">暂无邮件</p>}</section>
  </div>;
}

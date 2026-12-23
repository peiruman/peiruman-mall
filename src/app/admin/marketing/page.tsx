import { db } from "@/lib/db";
import { channelStatus } from "@/lib/marketing";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import SharePack from "./SharePack";
import LinkBuilder from "./LinkBuilder";
import { getSettings } from "@/lib/db";
import { brl } from "@/lib/utils";
import { CHANNELS, channelLabel, } from "@/lib/pricing";
import { spDay } from "@/lib/financeReport";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminMarketing() {
  await requirePermission("marketing"); // 服务端权限守卫：无 marketing 权限不查数据、跳回看板
  const since30 = new Date(Date.now() - 31 * 864e5);
  const [channels, schedules, products, agentChannels, clicks, daily, agents, paidOrders, recentClicks, settings] = await Promise.all([
    channelStatus(),
    db.contentSchedule.findMany({ orderBy: { scheduledAt: "asc" }, take: 50 }),
    db.product.findMany({ where: { active: true }, select: { id: true, nameZh: true, namePt: true, slug: true } }),
    db.agentChannel.groupBy({ by: ["channel"], _count: { _all: true } }),
    db.linkClick.groupBy({ by: ["channel"], _count: { _all: true } }),
    db.material.findFirst({ where: { dailyPick: true }, orderBy: { createdAt: "desc" } }),
    db.agentProfile.findMany({ where: { status: "approved" }, select: { slug: true, storeName: true }, orderBy: { storeName: "asc" } }),
    db.order.findMany({ where: { status: { in: ["paid", "shipped", "delivered"] } }, select: { channel: true, total: true } }),
    db.linkClick.findMany({ where: { createdAt: { gte: since30 } }, select: { createdAt: true } }),
    getSettings()]);
  const clickOf = (ch: string) => clicks.find(c => c.channel === ch)?._count._all || 0;
  const traffic = CHANNELS.map(ch => ({ ch, clicks: clickOf(ch),
    orders: paidOrders.filter(o => (o.channel || "direct") === ch).length,
    sales: paidOrders.filter(o => (o.channel || "direct") === ch).reduce((sum, o) => sum + o.total, 0) }));
  const clickTrend = Array.from({ length: 30 }, (_, i) => {
    const key = spDay(new Date(Date.now() - (29 - i) * 864e5));
    return { key, n: recentClicks.filter(c => spDay(c.createdAt) === key).length };
  });
  const maxClicks = Math.max(1, ...clickTrend.map(t => t.n));
  const gaId = settings.googleAnalyticsId || "";
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-black">营销媒体中心</h1>
      <p className="text-sm text-gray-500 mt-1">帮代理推广：总部配五渠道接口、每日推品、素材与 AI 文案；代理在自己后台绑账号、一键转发、排期并看数据。</p></div>
      <section className="grid sm:grid-cols-3 gap-3 text-sm">
        <div className="border rounded-2xl p-4 bg-cream"><div className="text-gray-500">今日每日推品</div><b>{daily ? daily.titleZh : "未设置（素材库标记 dailyPick）"}</b><div><a className="text-brand font-bold" href="/admin/materiais">去素材库设置 →</a></div></div>
        <div className="border rounded-2xl p-4 bg-white"><div className="text-gray-500">代理已绑推广账号</div><b>{agentChannels.reduce((sum, x) => sum + x._count._all, 0)} 个</b><div className="text-gray-500">{agentChannels.map((x) => `${x.channel} ${x._count._all}`).join(" · ") || "暂无"}</div></div>
        <div className="border rounded-2xl p-4 bg-white"><div className="text-gray-500">推广链接点击</div><b>{clicks.reduce((sum, x) => sum + x._count._all, 0)} 次</b><div className="text-gray-500">{clicks.map((x) => `${x.channel} ${x._count._all}`).join(" · ") || "暂无"}</div></div>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-3">渠道绑定（密钥在 .env 或系统设置填写，未配置为演示模式）</div>
        <div className="space-y-3">{channels.map(c => (
          <div key={c.id} className="flex flex-wrap gap-2 items-start border-b pb-3 last:border-0 text-sm">
            <span className="flex-1 min-w-[200px]"><b>{c.name}</b><br /><span className="text-gray-500">{c.desc}</span><br /><span className="text-xs text-gray-400">申请：{c.apply}</span></span>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${c.configured ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>{c.configured ? "已配置" : "演示模式"}</span>
          </div>))}</div>
        <p className="text-xs text-gray-400 mt-3">Google Merchant Center 产品 feed：<code>/feed/google.xml</code>（提交到 Merchant Center 即可）。像素/GA 在系统设置填 ID 后全站自动注入。</p>
      </section>
      <LinkBuilder products={JSON.parse(JSON.stringify(products))} agents={JSON.parse(JSON.stringify(agents))} />
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-1">📈 流量统计汇总（站内）</h2>
        <p className="text-sm text-gray-500 mb-3">点击来自推广链接（LinkClick），订单/销售额按订单来源渠道（channel）汇总。
          {gaId ? <>GA/GTM 已配置（{gaId}），站外流量细节到 Google Analytics 看；此处为站内归因口径。</>
            : <>⚠️ GA/GTM 未配置（系统设置填 googleAnalyticsId 后全站注入），当前只有站内点击/订单归因统计，无站外流量数据。</>}
          {" "}明细对账见 <a className="text-brand font-bold" href="/admin/relatorios">渠道统计与财务对账</a>。</p>
        <div className="space-y-1 text-sm mb-4">{traffic.map(t => (
          <div key={t.ch} className="flex justify-between border-b last:border-0 py-1">
            <span>{channelLabel(t.ch, true)}</span>
            <span className="text-gray-500">点击 {t.clicks} · 订单 {t.orders} · 转化 {t.clicks ? (t.orders / t.clicks * 100).toFixed(1) : "0.0"}% · <b className="text-brand">{brl(t.sales)}</b></span>
          </div>))}</div>
        <div className="text-sm font-bold mb-2">近30天推广链接点击</div>
        <div className="flex items-end gap-1 h-20">
          {clickTrend.map(t => <div key={t.key} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full" title={`${t.key} 点击 ${t.n}`}>
            <div className="w-full max-w-6 rounded-t bg-sky-500" style={{ height: `${Math.max(3, t.n / maxClicks * 62)}px` }} />
            <span className="text-[10px] text-gray-400 mt-1">{t.key.slice(8)}</span></div>)}
        </div>
      </section>
      <SharePack products={JSON.parse(JSON.stringify(products))} />
      <section className="space-y-3">
        <h2 className="font-black">内容发布日历</h2>
        <SimpleForm title="新增排期" action="schedule.create" url="/api/marketing" fields={[
          { key: "title", label: "标题" },
          { key: "channel", label: "渠道", type: "select", options: ["whatsapp", "instagram", "facebook", "tiktok", "google"] },
          { key: "scheduledAt", label: "发布时间", type: "datetime-local" },
          { key: "mediaUrl", label: "素材链接" },
          { key: "contentPt", label: "文案（葡语）", type: "textarea" },
          { key: "contentZh", label: "文案（中文）", type: "textarea" }]} />
        {schedules.map(s => (
          <div key={s.id} className="border rounded-2xl p-4 bg-white text-sm flex flex-wrap gap-3 items-center">
            <span className="flex-1"><b>{s.title}</b> · {s.channel} · {new Date(s.scheduledAt).toLocaleString("pt-BR")} · {s.status}
              <br /><span className="text-gray-500">{s.contentPt}</span></span>
            {s.status === "planned" && <ActionBtn url="/api/marketing" body={{ action: "schedule.update", id: s.id, status: "published" }} label="标记已发布" />}
            <ActionBtn url="/api/marketing" body={{ action: "schedule.delete", id: s.id }} label="删除" confirmText="确认删除排期？" />
          </div>))}
      </section>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import { CHANNELS, channelLabel } from "@/lib/pricing";
import { BarChart } from "@/components/AgentTools";
export const dynamic = "force-dynamic";
export default async function AgentReports({ searchParams }: { searchParams: { range?: string } }) {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const range = ["7", "30", "90"].includes(searchParams.range || "") ? parseInt(searchParams.range!) : 30;
  const from = new Date(Date.now() - range * 864e5);
  const [orders, clicks, comms, listings] = await Promise.all([
    db.order.findMany({ where: { agentSlug: agent.slug, createdAt: { gte: from } }, include: { items: true }, orderBy: { createdAt: "asc" } }),
    db.linkClick.findMany({ where: { agentSlug: agent.slug, createdAt: { gte: from } } }),
    db.commission.findMany({ where: { agentId: agent.id, createdAt: { gte: from }, status: { not: "reversed" } } }),
    db.agentProduct.findMany({ where: { agentId: agent.id }, include: { product: true } })]);
  const paid = orders.filter(o => ["paid", "shipped", "delivered"].includes(o.status));
  const sales = paid.reduce((s, o) => s + o.total, 0);
  const profit = comms.reduce((s, c) => s + c.amount, 0);
  const conv = clicks.length ? (paid.length / clicks.length) * 100 : 0;
  const buckets = range <= 7 ? 7 : range <= 30 ? 10 : 12;
  const bucketMs = (range * 864e5) / buckets;
  const series = Array.from({ length: buckets }, (_, i) => {
    const start = from.getTime() + i * bucketMs, end = start + bucketMs;
    const value = paid.filter(o => { const t = new Date(o.createdAt).getTime(); return t >= start && t < end; }).reduce((s, o) => s + o.total, 0);
    return { label: new Date(start).toISOString().slice(5, 10), value: Math.round(value) };
  });
  const byChannel = CHANNELS.map(ch => ({
    ch, clicks: clicks.filter(c => c.channel === ch).length,
    orders: paid.filter(o => (o.channel || "direct") === ch).length,
    sales: paid.filter(o => (o.channel || "direct") === ch).reduce((s, o) => s + o.total, 0) }));
  const funnel = [[zh ? "链接点击" : "Cliques", clicks.length], [zh ? "下单" : "Pedidos criados", orders.length], [zh ? "付款成功" : "Pagos", paid.length]];
  const topProducts = listings.map(l => ({ name: zh ? l.product.nameZh : l.product.namePt,
    qty: paid.flatMap(o => o.items).filter(i => i.productId === l.productId).reduce((s, i) => s + i.qty, 0) }))
    .sort((a, b) => b.qty - a.qty).slice(0, 5);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 items-center">
        <h1 className="text-2xl font-black flex-1">{zh ? "数据报表" : "Relatórios"}</h1>
        {[7, 30, 90].map(r => <Link key={r} href={`/agent/relatorios?range=${r}`}
          className={`px-4 py-2 rounded-full border text-sm font-bold ${range === r ? "bg-brand text-white border-brand" : "bg-white"}`}>{zh ? `近${r}天` : `${r} dias`}</Link>)}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[[zh ? "销售额" : "Vendas", brl(sales)], [zh ? "佣金利润" : "Lucro (comissão)", brl(profit)],
          [zh ? "订单数" : "Pedidos pagos", paid.length], [zh ? "点击转化率" : "Conversão", `${conv.toFixed(1)}%`]].map(([k, v]) => (
          <div key={k as string} className="border rounded-2xl p-4 bg-white"><div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-brand">{v}</div></div>))}
      </div>
      <section className="border rounded-2xl p-4 bg-white"><h2 className="font-black">{zh ? "销售额趋势" : "Tendência de vendas"}</h2><BarChart data={series} zh={zh} money /></section>
      <div className="grid md:grid-cols-2 gap-4">
        <section className="border rounded-2xl p-4 bg-white">
          <h2 className="font-black mb-3">{zh ? "转化漏斗" : "Funil de conversão"}</h2>
          {funnel.map(([k, v], i) => (
            <div key={k as string} className="mb-2">
              <div className="flex justify-between text-sm"><span>{k}</span><b>{v}</b></div>
              <div className="h-3 bg-cream rounded-full mt-1"><div className="h-3 bg-brand rounded-full" style={{ width: `${funnel[0][1] ? Math.max(4, (Number(v) / Number(funnel[0][1])) * 100) : 4}%`, opacity: 1 - i * 0.25 }} /></div>
            </div>))}
        </section>
        <section className="border rounded-2xl p-4 bg-white">
          <h2 className="font-black mb-3">{zh ? "渠道效果" : "Por canal"}</h2>
          <div className="space-y-1 text-sm">{byChannel.map(c => (
            <div key={c.ch} className="flex justify-between border-b last:border-0 py-1">
              <span>{channelLabel(c.ch, zh)}</span><span className="text-gray-500">{zh ? "点击" : "cliques"} {c.clicks} · {zh ? "订单" : "pedidos"} {c.orders} · <b className="text-brand">{brl(c.sales)}</b></span>
            </div>))}</div>
        </section>
      </div>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">{zh ? "热销产品 TOP5" : "Top produtos"}</h2>
        <div className="space-y-1 text-sm">{topProducts.map((p, i) => (
          <div key={i} className="flex justify-between border-b last:border-0 py-1"><span>{i + 1}. {p.name}</span><b>{p.qty} {zh ? "件" : "un."}</b></div>))}
          {topProducts.every(p => p.qty === 0) && <p className="text-gray-400">{zh ? "该周期暂无销量" : "Sem vendas no período"}</p>}
        </div>
      </section>
    </div>
  );
}

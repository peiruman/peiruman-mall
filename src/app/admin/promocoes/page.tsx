import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { ActionBtn } from "@/components/AdminUI";
import FestivalLibrary from "@/components/FestivalLibrary";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminPromotions() {
  await requirePermission("marketing"); // 服务端权限守卫：无 marketing 权限不查数据、跳回看板
  const [promos, coupons] = await Promise.all([
    db.promotion.findMany({ include: { agent: true }, orderBy: { createdAt: "desc" } }),
    db.coupon.findMany({ include: { agent: true }, orderBy: { createdAt: "desc" } })]);
  const badge = (s: string) => <span className={`px-2 py-1 rounded-full text-xs font-bold ${s === "approved" ? "bg-green-100 text-green-700" : s === "pending" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`}>{s}</span>;
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-black">营销活动总控</h1>
      <p className="text-sm text-gray-500 mt-1">审核代理自建活动与优惠券，通过后才在代理店铺生效；可随时停用。</p></div>
      <FestivalLibrary created={[...new Set(promos.filter(p => p.festivalKey && !p.agentId).map(p => p.festivalKey!))]} />
      <section className="space-y-2"><h2 className="font-black">活动（满减/秒杀/套装）</h2>
        {promos.map(p => (
          <div key={p.id} className="border rounded-2xl p-3 bg-white text-sm flex flex-wrap gap-3 items-center">
            <span className="flex-1"><b>{p.titleZh || p.titlePt}</b> · {p.type} · {p.agent ? `代理 ${p.agent.storeName}` : "商家活动"}
              {p.type === "full_reduction" && <> · 满 {brl(p.threshold)} 减 {brl(p.discount)}</>}
              {p.type === "flash" && <> · -{Math.round(p.discount * 100)}%</>}
              {p.type === "bundle" && p.bundlePrice && <> · 套装 {brl(p.bundlePrice)}</>}</span>
            {badge(p.status)}
            {p.status !== "approved" && <ActionBtn body={{ action: "promotion.review", id: p.id, status: "approved" }} label="通过" />}
            {p.status === "pending" && <ActionBtn body={{ action: "promotion.review", id: p.id, status: "rejected" }} label="驳回" />}
            {p.status === "approved" && <ActionBtn body={{ action: "promotion.review", id: p.id, status: "disabled" }} label="停用" />}
            <ActionBtn body={{ action: "promotion.delete", id: p.id }} label="删除" confirmText="确认删除？" />
          </div>))}
        {promos.length === 0 && <p className="text-gray-400 text-sm">暂无活动</p>}
      </section>
      <section className="space-y-2"><h2 className="font-black">优惠券（商家 + 代理自建）</h2>
        {coupons.map(c => (
          <div key={c.id} className="border rounded-2xl p-3 bg-white text-sm flex flex-wrap gap-3 items-center">
            <span className="flex-1"><b>{c.code}</b> · {c.type === "percent" ? `${c.value}%` : brl(c.value)} · 满 {brl(c.minOrder)} · 已用 {c.usedCount}{c.usageLimit ? `/${c.usageLimit}` : ""} · {c.agent ? `代理 ${c.agent.storeName}` : "商家券"}</span>
            {badge(c.status)}
            {c.status !== "approved" && <ActionBtn body={{ action: "coupon.review", id: c.id, status: "approved" }} label="通过" />}
            {c.status === "pending" && <ActionBtn body={{ action: "coupon.review", id: c.id, status: "rejected" }} label="驳回" />}
            {c.status === "approved" && <ActionBtn body={{ action: "coupon.review", id: c.id, status: "disabled" }} label="停用" />}
          </div>))}
      </section>
    </div>
  );
}

import { db } from "@/lib/db";
import { customerAggregates, segmentMembers, ensureAutomationRules } from "@/lib/growth";
import GrowthAdmin from "./GrowthAdmin";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// 对照 Shopify/Nuvemshop/VTEX：弃购挽回 / 草稿订单 / 礼品卡 / 分群标签 / 自动化
export default async function Page() {
  await requirePermission("marketing"); // 服务端权限守卫：无 marketing 权限不查数据、跳回看板
  const [abandoned, drafts, giftCards, segments, rules, logs, products, customers] = await Promise.all([
    db.abandonedCart.findMany({ orderBy: { updatedAt: "desc" }, take: 100 }),
    db.draftOrder.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.giftCard.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { txs: { orderBy: { createdAt: "desc" }, take: 5 } } }),
    db.customerSegment.findMany({ orderBy: { createdAt: "desc" } }),
    ensureAutomationRules(),
    db.automationLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    db.product.findMany({ where: { active: true }, select: { id: true, namePt: true, nameZh: true, price: true, slug: true },
      orderBy: { salesCount: "desc" }, take: 200 }),
    customerAggregates(),
  ]);
  const segWithMembers = segments.map(s => ({ ...s, memberCount: segmentMembers(s, customers).length,
    members: segmentMembers(s, customers).slice(0, 20).map(c => c.email) }));
  const open = abandoned.filter(a => ["open", "reminded"].includes(a.status)).length;
  return <div className="space-y-5">
    <h1 className="text-2xl font-black uppercase tracking-tight">🚀 增长工具
      <span className="text-sm text-gray-400 font-normal"> 弃购待挽回{open} · 草稿{drafts.length} · 礼品卡{giftCards.length} · 分群{segments.length}</span></h1>
    <GrowthAdmin data={JSON.parse(JSON.stringify({ abandoned, drafts, giftCards, segments: segWithMembers, rules, logs, products, customers: customers.slice(0, 100) }))} />
  </div>;
}

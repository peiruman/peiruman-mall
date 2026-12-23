import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { PricingRow, LevelForm } from "@/components/AgentTools";
import { SimpleForm } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminPricing() {
  await requirePermission("pricing"); // 服务端权限守卫：无 pricing 权限不查数据、跳回看板
  const [products, levels, settings] = await Promise.all([
    db.product.findMany({ orderBy: { createdAt: "desc" } }),
    db.agentLevelConfig.findMany({ orderBy: { commissionRate: "asc" } }),
    db.siteSetting.findMany({ where: { key: { in: ["agentCouponAutoApprove", "agentPromoAutoApprove"] } } })]); // 只取需要的非密钥键，不全表拉设置
  const get = (k: string) => settings.find(s => s.key === k)?.value || "";
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-black">代理价格体系</h1>
      <p className="text-sm text-gray-500 mt-1">等级拿货价（青铜/白银/黄金）、商家限价（代理售价下限）、单品佣金率、等级佣金与团队佣金规则。</p></div>
      <section className="space-y-3"><h2 className="font-black">代理等级与佣金规则</h2>
        {levels.map(cfg => <LevelForm key={cfg.id} cfg={JSON.parse(JSON.stringify(cfg))} />)}
        {levels.length === 0 && <p className="text-gray-400 text-sm">暂无等级配置，运行 npm run db:seed 初始化。</p>}
      </section>
      <SimpleForm title="营销审核开关（1=代理活动/优惠券自动通过，0=需审核）" action="settings.save" initial={{
        agentCouponAutoApprove: get("agentCouponAutoApprove") || "0", agentPromoAutoApprove: get("agentPromoAutoApprove") || "0" }}
        fields={[{ key: "agentCouponAutoApprove", label: "代理优惠券自动通过 1/0" }, { key: "agentPromoAutoApprove", label: "代理活动自动通过 1/0" }]} />
      <section className="space-y-2"><h2 className="font-black">产品价格（零售 / 等级拿货 / 限价 / 佣金率）</h2>
        {products.map(p => <PricingRow key={p.id} p={JSON.parse(JSON.stringify(p))} />)}
      </section>
      <p className="text-xs text-gray-400">限价为空时以代理等级拿货价为售价下限。当前在售 {products.filter(p => p.active).length} 款，示例零售总额 {brl(products.reduce((s, p) => s + p.price, 0))}。</p>
    </div>
  );
}

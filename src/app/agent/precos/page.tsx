import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import { levelCost, minPrice } from "@/lib/pricing";
import { PriceRow, BulkPriceForm } from "@/components/AgentTools";
export const dynamic = "force-dynamic";
export default async function AgentPrices() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [listings, history] = await Promise.all([
    db.agentProduct.findMany({ where: { agentId: agent.id }, include: { product: true }, orderBy: [{ pinned: "desc" }, { sort: "asc" }, { createdAt: "desc" }] }),
    db.priceHistory.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" }, take: 30 })]);
  const prodMap = new Map(listings.map(l => [l.productId, l.product]));
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-black">{zh ? "价格管理" : "Gestão de preços"}</h1>
      <p className="text-sm text-gray-500 mt-1">{zh ? "你拥有完整定价权：单品改价、批量加价、限时折扣。商家设有限价，低于限价不可保存。" : "Você controla seus preços: ajuste individual, em massa e promoções. Preço mínimo da loja é respeitado."}</p></div>
      <BulkPriceForm zh={zh} />
      <div className="space-y-2">
        {listings.map(l => <PriceRow key={l.id} l={sanitizeForAgent(l, agent.level)} zh={zh} cost={levelCost(l.product, agent.level)} floor={minPrice(l.product, agent.level)} />)}
        {listings.length === 0 && <p className="text-gray-400 text-sm">{zh ? "暂无已铺货产品，先去选品铺货。" : "Nenhum produto ainda."}</p>}
      </div>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">{zh ? "价格变更历史" : "Histórico de preços"}</h2>
        <div className="space-y-1 text-sm">{history.map(h => (
          <div key={h.id} className="flex flex-wrap gap-2 justify-between border-b last:border-0 py-1">
            <span>{prodMap.get(h.productId) ? (zh ? prodMap.get(h.productId)!.nameZh : prodMap.get(h.productId)!.namePt) : h.productId}</span>
            <span className="text-gray-500">{brl(h.oldPrice)} → <b className="text-brand">{brl(h.newPrice)}</b> · {h.source} · {new Date(h.createdAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}</span>
          </div>))}
          {history.length === 0 && <p className="text-gray-400">{zh ? "暂无记录" : "Sem registros"}</p>}
        </div>
      </section>
    </div>
  );
}

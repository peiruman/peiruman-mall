import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import ListingGrid from "./ListingGrid";
export const dynamic = "force-dynamic";
export default async function AgentProducts() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [products, listings, variantPrices, materials] = await Promise.all([
    db.product.findMany({ where: { active: true }, include: { category: true, variants: { where: { active: true }, orderBy: { sort: "asc" } } }, orderBy: { salesCount: "desc" } }),
    db.agentProduct.findMany({ where: { agentId: agent.id } }),
    db.agentVariantPrice.findMany({ where: { agentId: agent.id } }),
    db.material.findMany({ where: { mediaUrl: { not: null } }, orderBy: { createdAt: "desc" }, take: 30 })]);
  return (
    <div>
      <h1 className="text-2xl font-black">{zh ? "选品市场 · 一键铺货" : "Escolher produtos"}</h1>
      <p className="text-sm text-gray-500 mt-1">
        {zh
          ? "点铺货即上架到你的专属店铺，可自定售价；出单后总部代发。预计收益 = 实收售价 × 佣金率（取代理佣金率与产品佣金率较高者），供货价只是定价下限参考，不另计差价。"
          : "Um clique e o produto entra na sua loja; nós enviamos. Seu ganho = preço de venda × taxa de comissão (a maior entre a sua taxa e a do produto). O custo é só referência de preço mínimo, sem margem extra."}
      </p>
      <ListingGrid products={sanitizeForAgent(products, agent.level)} listings={JSON.parse(JSON.stringify(listings))}
        agentRate={agent.commissionRate} zh={zh} approved={agent.status === "approved" && agent.identityStatus === "approved" && agent.faceStatus === "passed"} materials={JSON.parse(JSON.stringify(materials))} variantPrices={JSON.parse(JSON.stringify(variantPrices))} />
    </div>
  );
}

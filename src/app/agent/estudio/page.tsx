import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import StudioEditor from "./StudioEditor";
export const dynamic = "force-dynamic";
export default async function AgentStudio() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const listings = await db.agentProduct.findMany({ where: { agentId: agent.id, active: true },
    include: { product: true }, orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black">🎬 {zh ? "素材工作室（我的专属版本）" : "Estúdio de materiais"}</h1>
      <p className="text-sm text-gray-500">{zh
        ? "对已铺货商品换专属封面、图集（≤9图）、上传/AI生成专属视频、改自己的标题卖点——只在你的店铺生效，与官网和其他代理不同。店铺模板在「我的店铺」10套里选。"
        : "Capa, galeria, vídeo e título exclusivos da sua loja, diferentes da loja oficial."}</p>
      {listings.length === 0 && <p className="text-gray-400 text-sm">{zh ? "先到选品铺货上架商品，再来做专属素材。" : "Adicione produtos primeiro."}</p>}
      {listings.map(l => <StudioEditor key={l.id} listing={sanitizeForAgent(l, agent.level)} zh={zh} />)}
    </div>
  );
}

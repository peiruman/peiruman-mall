import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import StoreSettings from "./StoreSettings";
import { ActionBtn } from "@/components/AdminUI";
import { SectionForm } from "@/components/AgentTools";
import Link from "next/link";
export const dynamic = "force-dynamic";
export default async function AgentStore() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [listings, sections] = await Promise.all([
    db.agentProduct.findMany({ where: { agentId: agent.id }, include: { product: true }, orderBy: [{ pinned: "desc" }, { sort: "asc" }, { createdAt: "desc" }] }),
    db.agentStoreSection.findMany({ where: { agentId: agent.id }, orderBy: { sort: "asc" } })]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">{zh ? "我的店铺" : "Minha loja"}</h1>
      <StoreSettings agent={JSON.parse(JSON.stringify(agent))} zh={zh} />
      <div className="flex flex-wrap gap-2">
        <Link href="/agent/precos" className="border rounded-full px-4 py-2 text-sm font-bold bg-white">🏷️ {zh ? "价格管理" : "Preços"}</Link>
        <Link href="/agent/promocoes" className="border rounded-full px-4 py-2 text-sm font-bold bg-white">🎁 {zh ? "营销活动" : "Promoções"}</Link>
      </div>
      <h2 className="font-black">{zh ? "店铺栏目装修" : "Seções da loja"}</h2>
      <SectionForm zh={zh} />
      {sections.map(sec => (
        <div key={sec.id} className="space-y-2">
          <div className="flex gap-2 items-center text-sm"><span className="bg-cream rounded-full px-2 py-1 text-xs font-bold">{sec.type}</span>
            <b className="flex-1">{zh ? sec.titleZh || sec.titlePt : sec.titlePt}</b>
            <span className="text-gray-400">{sec.visible ? (zh ? "显示中" : "Visível") : (zh ? "已隐藏" : "Oculta")}</span>
            <ActionBtn url="/api/agent" body={{ action: "section.delete", id: sec.id }} label={zh ? "删除栏目" : "Excluir"} confirmText="?" /></div>
          <SectionForm zh={zh} section={JSON.parse(JSON.stringify(sec))} />
        </div>))}
      <h2 className="font-black">{zh ? "已铺货产品" : "Produtos na loja"}（{listings.length}）</h2>
      {listings.length === 0 && <p className="text-gray-400 text-sm">{zh ? "还没铺货，去选品市场看看吧" : "Nenhum produto ainda."}</p>}
      <div className="space-y-2">{listings.map(l => (
        <div key={l.id} className="border rounded-2xl p-3 bg-white flex items-center gap-3 text-sm">
          <img src={l.product.imageUrl} alt="" className="w-12 h-14 object-cover rounded-xl bg-cream" />
          <span className="flex-1 min-w-0"><b className="line-clamp-2">{zh ? l.product.nameZh : l.product.namePt}</b>
            <span className="text-gray-400">{zh ? "售价" : "Preço"} {brl(l.sellPrice)}{l.promoPrice ? ` · ${zh ? "折扣" : "promo"} ${brl(l.promoPrice)}` : ""} · {l.active ? (zh ? "上架中" : "Ativo") : (zh ? "已下架" : "Inativo")}</span></span>
          <ActionBtn url="/api/agent" body={{ action: "listing.update", id: l.id, active: !l.active }} label={l.active ? (zh ? "下架" : "Pausar") : (zh ? "上架" : "Ativar")} />
          <ActionBtn url="/api/agent" body={{ action: "listing.remove", id: l.id }} label={zh ? "移除" : "Remover"} confirmText={zh ? "确认移除？" : "Remover?"} />
        </div>))}</div>
    </div>
  );
}

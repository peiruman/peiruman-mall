import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import { ActionBtn } from "@/components/AdminUI";
import { CouponForm, PromotionForm, ShareChannels } from "@/components/AgentTools";
import { AgentFestivalJoin } from "@/components/FestivalLibrary";
export const dynamic = "force-dynamic";
const statusLabel = (s: string, zh: boolean) => ({ pending: zh ? "待审核" : "Em análise", approved: zh ? "已通过" : "Aprovado", rejected: zh ? "已驳回" : "Recusado", disabled: zh ? "已停用" : "Desativado" } as any)[s] || s;
export default async function AgentPromotions() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const [coupons, promos, listings, festivals] = await Promise.all([
    db.coupon.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" } }),
    db.promotion.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" } }),
    db.agentProduct.findMany({ where: { agentId: agent.id }, include: { product: true } }),
    db.promotion.findMany({ where: { agentId: null, status: "approved", festivalKey: { not: null } }, orderBy: { startsAt: "asc" } })]);
  const products = listings.map(l => l.product);
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-black">{zh ? "营销活动" : "Promoções da minha loja"}</h1>
      <p className="text-sm text-gray-500 mt-1">{zh ? "自建优惠券、满减、秒杀、套装，审核通过后在你的店铺自动生效，下单自动抵扣。" : "Crie cupons e promoções; após aprovação valem automaticamente na sua loja."}</p></div>
      <AgentFestivalJoin festivals={JSON.parse(JSON.stringify(festivals))} zh={zh} />
      <ShareChannels zh={zh} slug={agent.slug} storeName={agent.storeName} />
      <CouponForm zh={zh} />
      <div className="space-y-2">{coupons.map(c => (
        <div key={c.id} className="border rounded-2xl p-3 bg-white text-sm flex flex-wrap gap-3 items-center">
          <span className="flex-1"><b>{c.code}</b> · {c.type === "percent" ? `${c.value}% OFF` : `${brl(c.value)} OFF`} · {zh ? "满" : "mín."} {brl(c.minOrder)} · {zh ? "已用" : "usos"} {c.usedCount}{c.usageLimit ? `/${c.usageLimit}` : ""}</span>
          <span className="px-2 py-1 rounded-full bg-cream text-xs font-bold">{statusLabel(c.status, zh)}</span>
          <ActionBtn url="/api/agent" body={{ action: "coupon.delete", id: c.id }} label={zh ? "删除" : "Excluir"} confirmText="?" />
        </div>))}</div>
      <PromotionForm zh={zh} products={sanitizeForAgent(products, agent.level)} />
      <div className="space-y-2">{promos.map(p => (
        <div key={p.id} className="border rounded-2xl p-3 bg-white text-sm flex flex-wrap gap-3 items-center">
          <span className="flex-1"><b>{zh ? p.titleZh || p.titlePt : p.titlePt}</b> · {p.type}
            {p.type === "full_reduction" && <> · {zh ? "满" : "acima de"} {brl(p.threshold)} {zh ? "减" : "-"} {brl(p.discount)}</>}
            {p.type === "flash" && <> · -{Math.round(p.discount * 100)}%</>}
            {p.type === "bundle" && p.bundlePrice && <> · {zh ? "套装价" : "kit"} {brl(p.bundlePrice)}</>}
            {p.endsAt && <> · {zh ? "截止" : "até"} {new Date(p.endsAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}</>}</span>
          <span className="px-2 py-1 rounded-full bg-cream text-xs font-bold">{statusLabel(p.status, zh)}</span>
          <ActionBtn url="/api/agent" body={{ action: "promotion.delete", id: p.id }} label={zh ? "删除" : "Excluir"} confirmText="?" />
        </div>))}</div>
      <div className="flex flex-wrap gap-2">
        <Link href="/agent/marketing" className="border rounded-full px-4 py-2 text-sm font-bold bg-white">📅 {zh ? "内容发布日历" : "Calendário de conteúdo"}</Link>
        <Link href="/agent/materiais" className="border rounded-full px-4 py-2 text-sm font-bold bg-white">🎬 {zh ? "营销素材" : "Materiais"}</Link>
        <Link href={`/loja/${agent.slug}/poster`} target="_blank" className="border rounded-full px-4 py-2 text-sm font-bold bg-white">🖼️ {zh ? "生成分享海报" : "Gerar cartaz"}</Link>
      </div>
    </div>
  );
}

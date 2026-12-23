import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import AgentRecruitment from "@/components/AgentRecruitment";
import PlanCompare from "@/components/PlanCompare";
import { agentPlanState } from "@/lib/agentPlan";

export const dynamic = "force-dynamic";

// 代理中心公开页：招募区块置顶，未登录可看，点按钮注册/登录
export default async function RevendaPage() {
  const zh = getLang() === "zh";
  const user = await getCurrentUser().catch(() => null);
  const isAgent = user?.role === "agent";
  const planState = await agentPlanState(user?.agentProfile || {});
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="text-[11px] font-bold uppercase tracking-[0.28em] text-neutral-400">
        {zh ? "首页 › 代理中心" : "Início › Revenda"}
      </div>
      <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold uppercase tracking-tight">
        {zh ? "代理中心" : "Central do revendedor"}
      </h1>
      <p className="mt-3 text-sm text-neutral-500">
        {zh ? "还不了解合作模式？" : "Ainda não conhece o modelo?"}{" "}
        <Link href="/parceiros" className="font-bold text-black underline underline-offset-4">
          {zh ? "先看代理合作介绍（模式/佣金/四步开店）→" : "Veja como funciona ser parceiro (modelo, comissões e passo a passo) →"}
        </Link>
      </p>
      <div className="mt-8">
        <AgentRecruitment zh={zh}
          ctaHref={isAgent ? "/agent" : "/conta?tab=register&role=agent"}
          ctaLabel={isAgent ? (zh ? "进入代理后台" : "Abrir meu painel") : undefined} />
      </div>
      {/* 代理独立业务体系入口：专属商城/推广链接/佣金结算/代发订单（登录代理账号后使用） */}
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["/agent/loja", zh ? "专属商城" : "Minha loja", zh ? "装修你的店铺与海报" : "Personalize sua loja"],
          ["/agent/marketing", zh ? "推广链接" : "Link de divulgação", zh ? "分享链接与素材" : "Compartilhe e divulgue"],
          ["/agent/carteira", zh ? "佣金与结算" : "Comissões e saque", zh ? "佣金钱包 · Pix 提现" : "Carteira e saque via Pix"],
          ["/agent/pedidos", zh ? "代发订单" : "Pedidos", zh ? "订单由 PEIRUMAN 发货" : "Envio pela PEIRUMAN"],
        ].map(([href, title, sub]) => (
          <Link key={href} href={href} className="group border border-neutral-200 p-4 transition hover:border-neutral-950">
            <span className="block text-sm font-extrabold uppercase tracking-[0.08em]">{title}</span>
            <span className="mt-1 block text-xs text-neutral-500">{sub}</span>
            <span aria-hidden className="mt-3 block text-base font-light transition group-hover:translate-x-1">→</span>
          </Link>))}
      </div>
      <div className="mt-8"><PlanCompare zh={zh} state={JSON.parse(JSON.stringify(planState))} isAgent={isAgent} /></div>
      {!isAgent && (
        <p className="mt-6 text-sm text-neutral-500">
          {zh ? "已经是代理？" : "Já é revendedor?"}{" "}
          <Link href="/conta?tab=login" className="font-bold text-black underline underline-offset-4">
            {zh ? "登录代理后台" : "Entrar no painel"}
          </Link>
        </p>
      )}
    </div>
  );
}

import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLang } from "@/lib/i18n";
import { DomainForm } from "@/components/AgentOnboarding";
import SubdomainCard from "@/components/SubdomainCard";
import { mainDomain } from "@/lib/subdomain";
export const dynamic = "force-dynamic";

export default async function AgentDomainPage() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const cnameTarget = process.env.AGENT_DOMAIN_CNAME_TARGET || "lojas.peiruman.com.br";
  const aTarget = process.env.AGENT_DOMAIN_A_TARGET || "";
  const statusText: Record<string, [string, string]> = {
    none: ["未绑定", "Não conectado"], pending: ["审核中", "Em análise"],
    approved: ["已开通", "Ativo"], rejected: ["已驳回", "Rejeitado"],
  };
  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-black">{zh ? "我的独立域名网站" : "Meu site com domínio próprio"}</h1>
        <p className="text-sm text-gray-500 mt-1">{zh ? "顾客打开你的域名，看到的就是你的代理店铺；订单自动归因、总部代发。" : "Seu domínio abre sua loja; pedidos são rastreados e enviados pela central."}</p>
      </div>
      <section className="border rounded-3xl p-5 bg-white text-sm space-y-2">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <span>{zh ? "当前域名" : "Domínio"}：<b className="break-all">{agent.customDomain || "-"}</b></span>
          <span>{zh ? "审核状态" : "Status"}：<b>{zh ? statusText[agent.domainStatus][0] : statusText[agent.domainStatus][1]}</b></span>
          <span>HTTPS：<b>{agent.sslStatus}</b></span>
        </div>
        {agent.domainRejectReason && <p className="text-red-600 font-bold">{zh ? "驳回原因" : "Motivo"}：{agent.domainRejectReason}</p>}
        {agent.domainStatus === "approved" && agent.customDomain && (
          <p>{zh ? "访问地址" : "Endereço"}：<a className="text-brand font-bold break-all" href={`https://${agent.customDomain}`} target="_blank" rel="noreferrer">https://{agent.customDomain}</a>
          {agent.sslStatus !== "active" && <span className="text-amber-700"> · {zh ? "HTTPS 证书配置中，生效前可能无法安全访问" : "HTTPS em configuração"}</span>}</p>
        )}
        <p className="text-gray-500">{zh ? "平台店铺链接仍可使用" : "Link da plataforma"}：/loja/{agent.slug}</p>
      </section>
      <SubdomainCard sub={agent.subdomain || (agent.status === "approved" ? agent.slug : "")} main={mainDomain()} zh={zh} approved={agent.status === "approved" && agent.identityStatus === "approved"} />
      <DomainForm zh={zh} agent={JSON.parse(JSON.stringify(agent))} cnameTarget={cnameTarget} aTarget={aTarget} />
    </div>
  );
}

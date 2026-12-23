import { notFound, redirect } from "next/navigation";
import { mainDomain } from "@/lib/subdomain";
import { db } from "@/lib/db";
import { normalizeDomain } from "@/lib/identity";
import AgentStorefrontView from "@/components/AgentStorefront";
export const dynamic = "force-dynamic";

// 代理自有域名首页：中间件把自定义 Host 的 / 重写到这里；本地可用 /?domain=loja.exemplo.com.br 模拟
export default async function AgentCustomDomainHome({ params }: { params: { domain: string } }) {
  const domain = normalizeDomain(decodeURIComponent(params.domain));
  const main = mainDomain();
  if (domain.endsWith("." + main)) { // 三级域名 ana.peiruman.com.br
    const sub = domain.slice(0, -(main.length + 1));
    const a = await db.agentProfile.findFirst({
      where: { OR: [{ subdomain: sub }, { slug: sub }], status: "approved", identityStatus: "approved" },
      select: { slug: true, customDomain: true, domainStatus: true } });
    if (a) {
      if (a.customDomain && a.domainStatus === "approved" && a.customDomain !== domain) redirect(`https://${a.customDomain}`); // 绑自有域名后301
      return <AgentStorefrontView slug={a.slug} />;
    }
    // 三级前缀查不到时再按自有域名查（customDomain 本身可能是主域子域）
  }
  const agent = await db.agentProfile.findFirst({
    where: { customDomain: domain, domainStatus: "approved", status: "approved", identityStatus: "approved" },
    select: { slug: true },
  });
  if (!agent) return notFound();
  return <AgentStorefrontView slug={agent.slug} />;
}

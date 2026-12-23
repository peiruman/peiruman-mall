import AgentStorefrontView from "@/components/AgentStorefront";
import { isTemplateId } from "@/lib/templates";
export const dynamic = "force-dynamic";
// ?template=xxx 可预览任意模板效果（代理后台模板库预览用，不改变已保存模板）
export default async function AgentStorefront({ params, searchParams }: { params: { slug: string }; searchParams: any }) {
  return <AgentStorefrontView slug={params.slug} q={searchParams?.q} cat={searchParams?.cat} templateOverride={isTemplateId(searchParams?.template) ? searchParams.template : undefined} />;
}

import { ensureFreightTemplates } from "@/lib/freight";
import FreightAdmin from "./FreightAdmin";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const templates = await ensureFreightTemplates();
  return <div className="space-y-5">
    <div><h1 className="text-2xl font-black">🚚 运费模板</h1>
    <p className="text-sm text-gray-500 mt-1">按地区 CEP 区间 + 重量阶梯计费，满额包邮；产品在发布页绑定模板，结账按 CEP+重量实时计算，改完立即生效。</p></div>
    <FreightAdmin templates={JSON.parse(JSON.stringify(templates))} /></div>;
}

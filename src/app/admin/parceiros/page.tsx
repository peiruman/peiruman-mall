import { getSettings } from "@/lib/db";
import { requirePermission } from "@/lib/adminGuard";
import { parseParceirosConfig } from "@/lib/parceiros";
import ParceirosForm from "./ParceirosForm";

export const dynamic = "force-dynamic";

// 后台「代理落地页」配置：编辑 /parceiros 文案/图片/视频/评价/FAQ 与模块显隐排序，
// 保存走 settings.save 写 SiteSetting parceirosConfig（非密钥键，白名单已放行）。
export default async function AdminParceiros() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const cfg = parseParceirosConfig(settings.parceirosConfig);
  return <ParceirosForm initial={JSON.parse(JSON.stringify(cfg))} />;
}

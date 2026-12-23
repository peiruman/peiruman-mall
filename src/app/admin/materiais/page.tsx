import { db } from "@/lib/db";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminMaterials() {
  await requirePermission("marketing"); // 服务端权限守卫：无 marketing 权限不查数据、跳回看板
  const materials = await db.material.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">素材库管理（代理营销素材）</h1>
      <SimpleForm title="新增素材" action="material.save" fields={[
        { key: "titleZh", label: "标题（中文）" }, { key: "titlePt", label: "标题（葡语）" },
        { key: "type", label: "类型", type: "select", options: ["copy", "image", "video", "poster"] },
        { key: "mediaUrl", label: "素材链接（图片/视频URL）" },
        { key: "contentPt", label: "文案（葡语，代理一键复制）", type: "textarea" },
        { key: "contentZh", label: "文案（中文）", type: "textarea" }]} />
      {materials.map(m => (
        <div key={m.id} className="border rounded-2xl p-4 bg-white text-sm">
          <div className="flex items-center gap-3"><span className="flex-1"><b>{m.titleZh}</b> · {m.type}{m.dailyPick ? " · 每日推品" : ""}</span>
            <ActionBtn body={{ action: "material.delete", id: m.id }} label="删除" confirmText="确认删除？" /></div>
          <p className="text-gray-500 mt-2 whitespace-pre-line">{m.contentPt}</p>
          {m.mediaUrl && <a href={m.mediaUrl} target="_blank" className="text-brand text-xs">{m.mediaUrl}</a>}
        </div>))}
    </div>
  );
}

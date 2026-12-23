import { db, getSettings } from "@/lib/db";
import { SimpleForm, ActionBtn } from "@/components/AdminUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminCompliance() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const [words, logs, dataRequests, materials] = await Promise.all([
    db.bannedWord.findMany({ orderBy: [{ category: "asc" }, { word: "asc" }] }),
    db.complianceLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.dataRequest.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.agentProduct.findMany({ where: { OR: [{ customTitlePt: { not: null } }, { customCover: { not: null } }, { customVideoUrl: { not: null } }] },
      include: { agent: true, product: true }, orderBy: { createdAt: "desc" }, take: 50 })]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">🛡️ 合规与数据权利</h1>
      <p className="text-sm text-gray-500">违规词检测覆盖商品标题/描述、代理店铺名/公告、活动与推广文案：block 拦截发布并提示改法，warn 记录警告。代理被拦会收到站内通知。</p>
      <SimpleForm title="新增违规词" action="bannedWord.save" fields={[
        { key: "word", label: "违规词（中/葡）" },
        { key: "category", label: "类别", type: "select", options: ["medico", "absoluto", "marca", "proibido", "geral"] },
        { key: "level", label: "级别", type: "select", options: ["block", "warn"] },
        { key: "suggestion", label: "改法提示" }]} />
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-3">词库（{words.length}）</div>
        <div className="flex flex-wrap gap-2">
          {words.map(w => <span key={w.id} className={`text-xs rounded-full px-3 py-1 border ${w.level === "block" ? "bg-red-50 border-red-200 text-red-800" : "bg-amber-50 border-amber-200 text-amber-800"} ${w.active ? "" : "opacity-40"}`}>
            {w.word} · {w.category} · {w.level}
            <ActionBtn body={{ action: "bannedWord.save", data: { ...w, active: !w.active } }} label={w.active ? "停用" : "启用"} className="ml-2 underline" />
            <ActionBtn body={{ action: "bannedWord.delete", id: w.id }} label="删" confirmText="确认删除该词？" className="ml-1 underline text-red-600" />
          </span>)}
          {words.length === 0 && <p className="text-sm text-gray-400">词库为空时系统使用内置默认词库；运行 seed 可导入默认词库后在此维护。</p>}
        </div>
      </section>
      <section>
        <h2 className="font-black mb-2">拦截记录</h2>
        <div className="space-y-2">{logs.map(l => (
          <div key={l.id} className="border rounded-xl px-4 py-2 bg-white text-sm">
            <b>{l.action === "blocked" ? "⛔ 拦截" : "⚠️ 警告"}</b> · {l.scene} · {l.actorRole} {l.actorName} · {new Date(l.createdAt).toLocaleString("zh-CN")}
            <div className="text-gray-500">{JSON.parse(l.wordsJson || "[]").map((h: any) => `「${h.word}」${h.suggestion}`).join("；")}</div>
            <div className="text-gray-400 truncate">{l.excerpt}</div>
          </div>))}
          {logs.length === 0 && <p className="text-gray-400 text-sm">暂无拦截记录</p>}</div>
      </section>
      <section>
        <h2 className="font-black mb-2">代理专属素材审核（素材工作室）</h2>
        <div className="flex gap-2 items-center text-sm mb-3">
          <span>审核开关：<b>{settings.agentMaterialReview === "1" ? "开（代理素材需审核才在店铺生效）" : "关（保存即生效）"}</b></span>
          <ActionBtn body={{ action: "settings.save", data: { agentMaterialReview: settings.agentMaterialReview === "1" ? "0" : "1" } }}
            label={settings.agentMaterialReview === "1" ? "关闭审核" : "开启审核"} />
        </div>
        <div className="space-y-2">{materials.map(m => (
          <div key={m.id} className="border rounded-xl px-4 py-2 bg-white text-sm flex flex-wrap gap-2 items-center">
            {m.customCover && <img src={m.customCover} alt="" className="w-10 h-12 object-cover rounded-lg" />}
            <span className="flex-1"><b>{m.agent.storeName}</b> · {m.customTitleZh || m.product.nameZh} / {m.customTitlePt || m.product.namePt}
              {m.customVideoUrl ? " · 🎬专属视频" : ""} · {m.materialStatus}</span>
            {m.materialStatus === "pending" && <>
              <ActionBtn body={{ action: "agentMaterial.review", id: m.id, status: "approved" }} label="通过" />
              <ActionBtn body={{ action: "agentMaterial.review", id: m.id, status: "rejected", reason: "素材不符合规范，请修改" }} label="驳回" /></>}
          </div>))}
          {materials.length === 0 && <p className="text-gray-400 text-sm">暂无代理专属素材</p>}</div>
      </section>
      <section>
        <h2 className="font-black mb-2">消费者数据申请（LGPD 查阅/更正/删除）</h2>
        <div className="space-y-2">{dataRequests.map(r => (
          <div key={r.id} className="border rounded-xl px-4 py-2 bg-white text-sm flex flex-wrap gap-2 items-center">
            <span className="flex-1"><b>{r.type}</b> · {r.name} · {r.email} · {r.detail} · {r.status} · {new Date(r.createdAt).toLocaleDateString("zh-CN")}</span>
            {r.status === "pending" && <>
              <ActionBtn body={{ action: "dataRequest.review", id: r.id, status: "done" }} label="标记已处理" />
              <ActionBtn body={{ action: "dataRequest.review", id: r.id, status: "rejected" }} label="驳回" /></>}
          </div>))}
          {dataRequests.length === 0 && <p className="text-gray-400 text-sm">暂无申请（入口在隐私政策页）</p>}</div>
      </section>
    </div>
  );
}

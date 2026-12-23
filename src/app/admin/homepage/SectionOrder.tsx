"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, ActionBtn, ImageInput } from "@/components/AdminUI";
const TYPE_LABEL: any = { hero: "主海报", categories: "品类入口", category: "类目产品", featured: "爆款区", new: "新品区", banner: "活动横幅", agent: "代理招募", video: "视频卡片", reviews: "评价区" };
export default function SectionOrder({ sections }: { sections: any[] }) {
  const router = useRouter();
  const [list, setList] = useState(sections);
  const move = async (idx: number, dir: number) => {
    const next = [...list]; const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]]; setList(next);
    await callApi("/api/admin", { action: "section.reorder", ids: next.map(s => s.id) });
    router.refresh();
  };
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-2">
      <div className="font-bold">栏目管理（排序 / 显隐 / 编辑 / 删除）</div>
      {list.map((s, idx) => (
        <details key={s.id} className="border rounded-xl">
          <summary className="px-3 py-2 cursor-pointer text-sm flex items-center gap-2">
            <span className="bg-cream text-brand font-bold px-2 py-0.5 rounded-full text-xs">{TYPE_LABEL[s.type] || s.type}</span>
            <span className="flex-1 truncate">{s.titleZh} / {s.titlePt}{s.categorySlug ? ` · 类目:${s.categorySlug}` : ""}</span>
            <span className="text-xs text-gray-400">{s.visible ? "显示" : "隐藏"}</span>
          </summary>
          <div className="p-3 border-t flex gap-2 flex-wrap">
            <button className="text-sm border rounded-full px-3 py-1" onClick={() => move(idx, -1)}>↑ 上移</button>
            <button className="text-sm border rounded-full px-3 py-1" onClick={() => move(idx, 1)}>↓ 下移</button>
            <ActionBtn body={{ action: "section.save", data: { ...s, visible: !s.visible } }} label={s.visible ? "隐藏" : "显示"} />
            <ActionBtn body={{ action: "section.delete", id: s.id }} label="删除栏目" confirmText="确认删除该栏目？" className="text-sm border border-red-300 text-red-600 rounded-full px-3 py-1" />
          </div>
          <EditSection s={s} />
        </details>))}
    </section>
  );
}
function EditSection({ s }: { s: any }) {
  const router = useRouter();
  const [f, setF] = useState(s);
  const input = "border rounded-xl px-3 py-2 text-sm w-full";
  return (
    <form className="p-3 pt-0 grid sm:grid-cols-2 gap-2" onSubmit={async e => {
      e.preventDefault();
      const d = await callApi("/api/admin", { action: "section.save", data: f });
      if (d.ok) router.refresh();
    }}>
      <input className={input} placeholder="标题（中文）" value={f.titleZh} onChange={e => setF({ ...f, titleZh: e.target.value })} />
      <input className={input} placeholder="标题（葡语）" value={f.titlePt} onChange={e => setF({ ...f, titlePt: e.target.value })} />
      <div className="sm:col-span-2"><ImageInput label="栏目图片（海报/横幅/视频封面）" hint="推荐尺寸 1920×1080（16:9 横图）；活动横幅图会用作活动专题封面" value={f.imageUrl || ""} onChange={(v: string) => setF({ ...f, imageUrl: v })} /></div>
      <input className={input} placeholder="链接" value={f.linkUrl || ""} onChange={e => setF({ ...f, linkUrl: e.target.value })} />
      <input className={input} placeholder="调用类目 slug（类目产品栏目，如 outdoor）" value={f.categorySlug || ""} onChange={e => setF({ ...f, categorySlug: e.target.value })} />
      <button className="bg-brand text-white text-sm font-bold rounded-full px-4 py-2 justify-self-start">保存栏目</button>
    </form>
  );
}

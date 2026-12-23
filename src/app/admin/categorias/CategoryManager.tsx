"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, ImageInput } from "@/components/AdminUI";
import CategoryIcon, { CATEGORY_ICON_KEYS } from "@/components/CategoryIcon";
const input = "border rounded-xl px-3 py-2 text-sm w-full";
const ICONS = [...CATEGORY_ICON_KEYS]; // SVG 图标 key，前台 CategoryIcon 渲染
export default function CategoryManager({ categories }: any) {
  const router = useRouter();
  const bySort = (a: any, b: any) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.slug).localeCompare(String(b.slug));
  const parents = categories.filter((c: any) => !c.parentId).slice().sort(bySort);
  const childrenOf = (id: string) => categories.filter((c: any) => c.parentId === id).slice().sort(bySort);
  const orphans = categories.filter((c: any) => c.parentId && !categories.some((p: any) => p.id === c.parentId));
  const [f, setF] = useState<any>({ nameZh: "", namePt: "", slug: "", icon: "tent", imageUrl: "", sort: categories.length + 1, active: true, parentId: "" });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const save = async (data: any) => { const d = await callApi("/api/admin", { action: "category.save", data }); if (d.ok) router.refresh(); return d; };
  const move = async (id: string, dir: number) => { const d = await callApi("/api/admin", { action: "category.move", id, dir }); if (d.ok) router.refresh(); return d; };
  return (
    <div className="space-y-4">
      <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
        e.preventDefault(); const d = await save(f);
        if (d.ok) setF({ nameZh: "", namePt: "", slug: "", icon: "grid", imageUrl: "", sort: categories.length + 2, active: true, parentId: "" });
      }}>
        <div className="font-bold">➕ 新增类目（选父类=子类目，不选=一级大类进导航）</div>
        <div className="grid sm:grid-cols-3 gap-3">
          <select className={input} value={f.parentId} onChange={e => set("parentId", e.target.value)}>
            <option value="">— 一级大类（导航显示，悬停展开子类目）—</option>
            {parents.map((p: any) => <option key={p.id} value={p.id}>↳ 子类目，父类：{p.nameZh} / {p.namePt}</option>)}
          </select>
          <input required className={input} placeholder="类目名（中文）如 户外" value={f.nameZh} onChange={e => set("nameZh", e.target.value)} />
          <input required className={input} placeholder="类目名（葡语）如 Outdoor" value={f.namePt} onChange={e => set("namePt", e.target.value)} />
          <input required className={input} placeholder="slug（英文）如 outdoor" value={f.slug} onChange={e => set("slug", e.target.value)} />
          <ImageInput label="类目封面图（可选，首页品类入口优先用它）" hint="推荐尺寸 1200×1200（1:1 方图）" value={f.imageUrl} onChange={(v: string) => set("imageUrl", v)} />
          <input type="number" className={input} placeholder="排序（小在前）" value={f.sort} onChange={e => set("sort", e.target.value)} />
        </div>
        <div className="flex gap-1 flex-wrap items-center">
          <span className="text-sm mr-1">图标：</span>
          {ICONS.map(i => <button type="button" key={i} title={i} aria-label={i} onClick={() => set("icon", i)}
            className={`px-2 py-1.5 rounded-xl border ${f.icon === i ? "border-brand bg-cream" : "border-transparent"}`}><CategoryIcon icon={i} /></button>)}
          <button className="ml-auto bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">添加类目</button>
        </div>
        <p className="text-xs text-gray-400">添加后自动出现在前台导航、产品筛选和首页「品类入口」；到「首页装修」新增「类目产品」栏目即可在首页调用该类目产品。每行右侧 ↑↓ 调同级顺序、「隐藏/显示」控制前台导航是否出现（停用一级类目时其二级类目一并隐藏）；前台只显示启用类目。</p>
      </form>
      {parents.map((p: any, pi: number) => (
        <div key={p.id} className="space-y-2">
          <CategoryRow c={p} parents={parents} onSave={save} onMove={move} isFirst={pi === 0} isLast={pi === parents.length - 1} />
          {childrenOf(p.id).map((c: any, ci: number, arr: any[]) => (
            <div key={c.id} className="ml-6 sm:ml-10"><CategoryRow c={c} parents={parents} onSave={save} onMove={move} isFirst={ci === 0} isLast={ci === arr.length - 1} /></div>))}
        </div>))}
      {orphans.length > 0 && <div className="space-y-2">
        <div className="text-sm font-bold text-red-600">⚠️ 父类不存在的类目（前台不显示，请在编辑里改选父类或改为一级）</div>
        {orphans.map((c: any) => <CategoryRow key={c.id} c={c} parents={parents} onSave={save} onMove={move} isFirst isLast />)}
      </div>}
    </div>
  );
}
function CategoryRow({ c, parents, onSave, onMove, isFirst, isLast }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(c);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <details className="border rounded-2xl bg-white text-sm">
      <summary className="p-4 cursor-pointer flex items-center gap-3">
        {c.imageUrl ? <img src={c.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100"><CategoryIcon icon={c.icon} slug={c.slug} /></span>}
        <span className="flex-1">{c.parentId ? <span className="text-gray-400">↳ </span> : <span className="text-xs font-bold bg-black text-white rounded-full px-2 py-0.5 mr-1">大类</span>}<b>{c.nameZh}</b> / {c.namePt} · <span className="text-gray-400">{c.slug}</span> · {c._count.products} 个产品</span>
        <span className="text-xs text-gray-400 shrink-0" title="排序值（小在前）">#{c.sort ?? 0}</span>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${c.active ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-500"}`}>{c.active ? "显示中" : "已隐藏"}</span>
        <span className="flex gap-1 shrink-0" onClick={e => { e.preventDefault(); e.stopPropagation(); }}>
          <button type="button" title="上移" disabled={isFirst} onClick={() => onMove(c.id, -1)}
            className="border rounded-full w-8 h-8 disabled:opacity-30 hover:bg-neutral-100">↑</button>
          <button type="button" title="下移" disabled={isLast} onClick={() => onMove(c.id, 1)}
            className="border rounded-full w-8 h-8 disabled:opacity-30 hover:bg-neutral-100">↓</button>
          <button type="button" title={c.active ? "隐藏（前台导航不显示）" : "显示（前台导航出现）"}
            onClick={() => onSave({ ...c, active: !c.active })}
            className="border rounded-full px-3 h-8 text-xs font-bold hover:bg-neutral-100">{c.active ? "隐藏" : "显示"}</button>
        </span>
      </summary>
      <div className="border-t p-4 space-y-3">
        <div className="grid sm:grid-cols-3 gap-3">
          <input className={input} placeholder="中文名" value={f.nameZh} onChange={e => set("nameZh", e.target.value)} />
          <input className={input} placeholder="葡语名" value={f.namePt} onChange={e => set("namePt", e.target.value)} />
          <input className={input} placeholder="slug" value={f.slug} onChange={e => set("slug", e.target.value)} />
          <select className={input} value={ICONS.includes(f.icon) ? f.icon : "grid"} onChange={e => set("icon", e.target.value)} aria-label="图标">{ICONS.map(i => <option key={i} value={i}>图标 {i}</option>)}</select>
          <ImageInput label="类目封面图（首页品类入口优先用它）" hint="推荐尺寸 1200×1200（1:1 方图）" value={f.imageUrl || ""} onChange={(v: string) => set("imageUrl", v)} />
          <input type="number" className={input} placeholder="排序" value={f.sort} onChange={e => set("sort", e.target.value)} />
          <select className={input} value={f.parentId || ""} onChange={e => set("parentId", e.target.value)}>
            <option value="">— 一级大类 —</option>
            {parents.filter((p: any) => p.id !== c.id).map((p: any) => <option key={p.id} value={p.id}>↳ 父类：{p.nameZh} / {p.namePt}</option>)}
          </select>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <button className="bg-brand text-white font-bold px-4 py-2 rounded-full" onClick={() => onSave(f)}>保存</button>
          <button className="border rounded-full px-3 py-2" onClick={() => onSave({ ...c, active: !c.active })}>{c.active ? "隐藏（前台导航不显示）" : "显示（启用）"}</button>
          <a className="border rounded-full px-3 py-2" href={`/produtos?categoria=${c.slug}`} target="_blank">前台查看 ↗</a>
          <button className="ml-auto border border-red-300 text-red-600 rounded-full px-3 py-2" onClick={async () => {
            if (!confirm(`确认删除类目「${c.nameZh}」？有产品时会失败，请先移走产品或停用。`)) return;
            const d = await callApi("/api/admin", { action: "category.delete", id: c.id }); if (d.ok) router.refresh();
          }}>删除</button>
        </div>
      </div>
    </details>
  );
}

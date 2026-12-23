"use client";
// 本周特惠自主配置：多选商品+顺序上下移+展示数量+起止时间+背景图。
// 存 SiteSetting activityConfig JSON；未选商品时前台自动取特惠品；到期/未开始前台自动隐藏。
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, ImageInput } from "@/components/AdminUI";
import { parseActivityConfig } from "@/lib/activity";

export default function ActivityConfig({ initial, products }: { initial?: string; products: any[] }) {
  const router = useRouter();
  const init = parseActivityConfig(initial);
  const [ids, setIds] = useState<string[]>(init.productIds.filter(id => products.some(p => p.id === id)));
  const [count, setCount] = useState(init.count);
  const [startAt, setStartAt] = useState(init.startAt.slice(0, 16));
  const [endAt, setEndAt] = useState(init.endAt.slice(0, 16));
  const [bg, setBg] = useState(init.bgImageUrl);
  const [discountPercent, setDiscountPercent] = useState(init.discountPercent);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const list = products.filter(p => !q || `${p.nameZh} ${p.namePt}`.toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  const toggle = (id: string) => setIds(v => v.includes(id) ? v.filter(x => x !== id) : [...v, id]);
  const move = (i: number, d: number) => setIds(v => { const a = [...v]; const j = i + d; if (j < 0 || j >= a.length) return v; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const save = async () => {
    const cfg = { productIds: ids, count, discountPercent: Math.min(90, Math.max(0, Number(discountPercent) || 0)), startAt: startAt ? new Date(startAt).toISOString() : "", endAt: endAt ? new Date(endAt).toISOString() : "", bgImageUrl: bg };
    const r = await callApi("/api/admin", { action: "settings.save", data: { activityConfig: JSON.stringify(cfg) } });
    setMsg(r?.error || "已保存，前台立即生效"); router.refresh();
  };
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-3">
      <div className="font-bold">🔥 本周特惠自主设置</div>
      <p className="text-sm text-gray-500">勾选特惠商品并上下移排顺序；不勾选则前台自动取真实特惠品（划线价&gt;售价）。活动折扣填百分比：20=8折、0=不打折（用原价/划线价逻辑）；折扣只对特惠商品生效，首页展示价与结账价一致，到期自动下架且特惠价失效恢复原价。活动折扣可与 Pix/优惠券叠加（Pix 与优惠券之间仍不叠加、取优惠大的），总折扣受系统上限保护。设了开始/结束时间：未开始不显示、到期自动隐藏。背景图优先于下方专题封面图。</p>
      <div className="flex flex-wrap gap-3 items-end">
        <label className="text-sm">活动折扣%（20=8折，0=不打折）<input type="number" min={0} max={90} step="0.5" value={discountPercent} onChange={e => setDiscountPercent(Number(e.target.value))} className="mt-1 block w-28 border rounded-lg px-2 py-1.5" /></label>
        <label className="text-sm">展示数量<input type="number" min={1} max={24} value={count} onChange={e => setCount(Number(e.target.value))} className="mt-1 block w-24 border rounded-lg px-2 py-1.5" /></label>
        <label className="text-sm">开始时间（留空立即）<input type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} className="mt-1 block border rounded-lg px-2 py-1.5" /></label>
        <label className="text-sm">结束时间（留空长期）<input type="datetime-local" value={endAt} onChange={e => setEndAt(e.target.value)} className="mt-1 block border rounded-lg px-2 py-1.5" /></label>
      </div>
      <ImageInput label="活动背景图片（留空用专题封面图）" hint="推荐尺寸 1600×900（16:9 横图）" value={bg} onChange={setBg} />
      {ids.length > 0 && <div className="space-y-1">
        <div className="text-sm font-bold">已选 {ids.length} 件（展示顺序）</div>
        {ids.map((id, i) => <div key={id} className="flex items-center gap-2 text-sm border rounded-lg px-2 py-1">
          <span className="w-6 text-gray-400">{i + 1}</span>
          {byId.get(id)?.imageUrl && <img src={byId.get(id).imageUrl} alt="" className="w-8 h-8 object-cover rounded" />}
          <span className="flex-1 truncate">{byId.get(id)?.nameZh || byId.get(id)?.namePt || id}</span>
          <button type="button" onClick={() => move(i, -1)} className="px-2 border rounded">↑</button>
          <button type="button" onClick={() => move(i, 1)} className="px-2 border rounded">↓</button>
          <button type="button" onClick={() => toggle(id)} className="px-2 text-red-600">移除</button>
        </div>)}
      </div>}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索商品（中葡名）…" className="w-full border rounded-lg px-3 py-2 text-sm" />
      <div className="max-h-72 overflow-y-auto border rounded-xl divide-y">
        {list.map(p => <label key={p.id} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-gray-50">
          <input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)} />
          {p.imageUrl && <img src={p.imageUrl} alt="" className="w-8 h-8 object-cover rounded" />}
          <span className="flex-1 truncate">{p.nameZh} · {p.namePt}</span>
        </label>)}
        {!list.length && <div className="px-3 py-3 text-sm text-gray-400">没有匹配商品</div>}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} className="bg-brand text-white rounded-full px-5 py-2 text-sm font-bold">保存特惠设置</button>
        {msg && <span className="text-sm text-gray-600">{msg}</span>}
      </div>
    </section>
  );
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import UploadBtn from "@/components/UploadBtn";

async function act(body: any) {
  const d = await (await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) })).json();
  if (!d.ok) alert(d.error || "Erro");
  return d;
}
const STATUS: any = { pending: ["待审核", "bg-amber-100 text-amber-800"], approved: ["已上架", "bg-emerald-100 text-emerald-800"], hidden: ["已下架", "bg-neutral-200 text-neutral-600"] };

export default function RealLifeAdmin({ items, products }: { items: any[]; products: any[] }) {
  const router = useRouter();
  const [form, setForm] = useState<any>({ imageUrl: "", productId: "", author: "", captionPt: "", captionZh: "", sort: 0, status: "approved" });
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.imageUrl) return alert("请先上传实拍图");
    const d = await act({ action: "realLife.save", data: form });
    if (d.ok) { setForm({ imageUrl: "", productId: "", author: "", captionPt: "", captionZh: "", sort: 0, status: "approved" }); router.refresh(); }
  };
  const review = async (id: string, status: string) => { await act({ action: "realLife.review", id, status }); router.refresh(); };
  const del = async (id: string) => { if (confirm("删除这张实拍图？")) { await act({ action: "realLife.delete", id }); router.refresh(); } };
  const inp = "border rounded-lg px-3 py-2 text-sm bg-white w-full";
  return <div className="space-y-6">
    <div className="bg-white border rounded-2xl p-5 space-y-3">
      <div className="font-bold">上传实拍图</div>
      <div className="flex gap-4 flex-wrap items-start">
        <div className="w-36 h-36 bg-neutral-100 rounded-xl overflow-hidden flex items-center justify-center shrink-0">
          {form.imageUrl ? <img src={form.imageUrl} alt="" className="w-full h-full object-cover" /> : <span className="text-gray-400 text-sm">方形实拍图</span>}
        </div>
        <div className="flex-1 min-w-64 grid sm:grid-cols-2 gap-3">
          <UploadBtn accept="image/*" label="📷 上传实拍图" onUrl={u => set("imageUrl", u)} />
          <select className={inp} value={form.productId} onChange={e => set("productId", e.target.value)}>
            <option value="">关联产品（点图跳转）</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.nameZh || p.namePt}</option>)}
          </select>
          <input className={inp} placeholder="拍摄者，如 @maria.s" value={form.author} onChange={e => set("author", e.target.value)} />
          <input className={inp} type="number" placeholder="排序（小在前）" value={form.sort} onChange={e => set("sort", e.target.value)} />
          <input className={inp} placeholder="葡语说明（可选）" value={form.captionPt} onChange={e => set("captionPt", e.target.value)} />
          <input className={inp} placeholder="中文说明（可选）" value={form.captionZh} onChange={e => set("captionZh", e.target.value)} />
        </div>
      </div>
      <button onClick={save} className="bg-black text-white rounded-full px-6 py-2.5 text-sm font-bold uppercase tracking-wider">保存并上架</button>
      <span className="text-xs text-gray-400 ml-3">顾客投稿/代理素材先存待审核，在下方审核通过再上架。</span>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
      {items.map(it => <div key={it.id} className="bg-white border rounded-2xl overflow-hidden">
        <div className="relative aspect-square bg-neutral-100">
          <img src={it.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <span className={`absolute top-2 left-2 text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS[it.status]?.[1]}`}>{STATUS[it.status]?.[0]}</span>
        </div>
        <div className="p-3 space-y-1 text-sm">
          <div className="font-bold truncate">{it.author || "—"}</div>
          <div className="text-gray-500 truncate">{it.product ? (it.product.nameZh || it.product.namePt) : "未关联产品"}</div>
          {(it.captionZh || it.captionPt) && <div className="text-gray-400 text-xs truncate">{it.captionZh || it.captionPt}</div>}
          <div className="flex gap-1.5 pt-1 flex-wrap">
            {it.status !== "approved" && <button onClick={() => review(it.id, "approved")} className="bg-emerald-700 text-white rounded-full px-3 py-1 text-xs font-bold">上架</button>}
            {it.status === "approved" && <button onClick={() => review(it.id, "hidden")} className="border rounded-full px-3 py-1 text-xs font-bold">下架</button>}
            {it.status !== "pending" && <button onClick={() => review(it.id, "pending")} className="border rounded-full px-3 py-1 text-xs">待审核</button>}
            <button onClick={() => del(it.id)} className="text-red-600 rounded-full px-2 py-1 text-xs">删除</button>
          </div>
        </div>
      </div>)}
      {!items.length && <p className="text-gray-400 text-sm">还没有实拍图，上传第一张吧。</p>}
    </div>
  </div>;
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import UploadBtn from "./UploadBtn";
import { toast } from "./Toast";

export async function callApi(url: string, body: any) {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ ok: false, error: `Erro ${res.status}` }));
    if (!data.ok) toast(data.error || "Erro / 操作失败", false);
    return data;
  } catch { const d = { ok: false, error: "Falha de rede, tente de novo / 网络异常，请重试" }; toast(d.error, false); return d; }
}
// 刷新并保持滚动位置，避免操作后页面往上跳
export function refreshKeepScroll(router: any) {
  const y = window.scrollY; router.refresh();
  requestAnimationFrame(() => window.scrollTo(0, y));
  setTimeout(() => window.scrollTo(0, y), 120);
  setTimeout(() => window.scrollTo(0, y), 400);
}
export function ActionBtn({ url = "/api/admin", body, label, className = "text-sm border rounded-full px-3 py-1 hover:bg-gray-50", confirmText }: any) {
  const router = useRouter();
  return <button type="button" className={className} onClick={async () => {
    if (confirmText && !confirm(confirmText)) return;
    const d = await callApi(url, body); if (d.ok) refreshKeepScroll(router);
  }}>{label}</button>;
}
const input = "w-full border rounded-xl px-3 py-2 text-sm";
export function ProductForm({ categories, product }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(product ? { ...product, colors: JSON.parse(product.colorsJson || "[]").join(","), sizes: JSON.parse(product.sizesJson || "[]").join(","),
      images: (() => { try { return JSON.parse(product.imagesJson || "[]").join("\n"); } catch { return ""; } })() }
    : { slug: "", namePt: "", nameZh: "", descPt: "", descZh: "", price: "", compareAtPrice: "", agentPrice: "", commissionRate: 0.1, stock: 100, imageUrl: "/images/placeholder.svg", colors: "", sizes: "", categoryId: categories[0]?.id, active: true, featured: false });
  const [aiMsg, setAiMsg] = useState("");
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const aiDesc = async () => {
    const d = await callApi("/api/ai", { action: "product-desc", namePt: f.namePt, nameZh: f.nameZh });
    if (d.ok) { setF({ ...f, descPt: d.pt, descZh: d.zh }); setAiMsg(d.source === "ai-api" ? "AI生成 ✓" : "本地模板生成（配置OPENAI_API_KEY后走真AI）"); }
  };
  return (
    <form className="border rounded-2xl p-4 space-y-3 bg-white" onSubmit={async e => {
      e.preventDefault();
      const d = await callApi("/api/admin", { action: "product.save", data: { ...f, colors: f.colors.split(",").map((s: string) => s.trim()).filter(Boolean), sizes: f.sizes.split(",").map((s: string) => s.trim()).filter(Boolean) } });
      if (d.ok) refreshKeepScroll(router);
    }}>
      <div className="font-bold">{product ? "编辑产品" : "新增产品"}</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <input required className={input} placeholder="名称（葡语）" value={f.namePt} onChange={e => set("namePt", e.target.value)} />
        <input required className={input} placeholder="名称（中文）" value={f.nameZh} onChange={e => set("nameZh", e.target.value)} />
        <input required className={input} placeholder="slug（URL英文）" value={f.slug} onChange={e => set("slug", e.target.value)} />
        <select className={input} value={f.categoryId} onChange={e => set("categoryId", e.target.value)}>
          {categories.map((c: any) => <option key={c.id} value={c.id}>{c.nameZh} / {c.namePt}</option>)}
        </select>
        <input required type="number" step="0.01" className={input} placeholder="零售价 BRL" value={f.price} onChange={e => set("price", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder="划线原价 BRL（>零售价进优惠区，可空）" value={f.compareAtPrice || ""} onChange={e => set("compareAtPrice", e.target.value)} />
        <input required type="number" step="0.01" className={input} placeholder="代理拿货价 BRL" value={f.agentPrice} onChange={e => set("agentPrice", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder="佣金率（如0.1）" value={f.commissionRate} onChange={e => set("commissionRate", e.target.value)} />
        <input type="number" className={input} placeholder="库存" value={f.stock} onChange={e => set("stock", e.target.value)} />
        <div className="flex gap-2 items-center"><input className={input} placeholder="封面图URL" value={f.imageUrl} onChange={e => set("imageUrl", e.target.value)} />
          <UploadBtn accept="image/*" label="上传封面" onUrl={u => set("imageUrl", u)} /></div>
        <div className="flex gap-2 items-center"><input className={input} placeholder="商品视频URL MP4/WebM（1条）" value={f.videoUrl || ""} onChange={e => set("videoUrl", e.target.value)} />
          <UploadBtn accept="video/mp4,video/webm" label="上传视频" onUrl={u => set("videoUrl", u)} /></div>
        <input className={input} placeholder="颜色（逗号分隔）" value={f.colors} onChange={e => set("colors", e.target.value)} />
        <input className={input} placeholder="尺码（逗号分隔）" value={f.sizes} onChange={e => set("sizes", e.target.value)} />
        <input className={input} placeholder="NCM（NF-e预留）" value={f.ncm || ""} onChange={e => set("ncm", e.target.value)} />
      </div>
      <div className="space-y-2">
        <textarea className={input} rows={3} placeholder="商品图集：每行一个图片URL，最多9图（卡片轮播/详情画廊）" value={f.images || ""} onChange={e => set("images", e.target.value)} />
        <UploadBtn accept="image/*" label="上传图集图片" onUrl={u => set("images", [f.images, u].filter(Boolean).join("\n"))} />
      </div>
      <textarea className={input} rows={3} placeholder="描述（葡语）" value={f.descPt} onChange={e => set("descPt", e.target.value)} />
      <textarea className={input} rows={2} placeholder="描述（中文）" value={f.descZh} onChange={e => set("descZh", e.target.value)} />
      <div className="flex gap-4 text-sm items-center flex-wrap">
        <label className="flex gap-1 items-center"><input type="checkbox" checked={f.active} onChange={e => set("active", e.target.checked)} /> 上架</label>
        <label className="flex gap-1 items-center"><input type="checkbox" checked={f.featured} onChange={e => set("featured", e.target.checked)} /> 爆款推荐</label>
        <label className="flex gap-1 items-center" title="低值品等：退货退款后货品不回库"><input type="checkbox" checked={!!f.noRestock} onChange={e => set("noRestock", e.target.checked)} /> 永久发放/退款不退货（不回库）</label>
        <button type="button" onClick={aiDesc} className="border rounded-full px-3 py-1 text-sm">🤖 AI写描述</button>
        {aiMsg && <span className="text-xs text-gray-400">{aiMsg}</span>}
        <button className="ml-auto bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">保存</button>
      </div>
    </form>
  );
}
// 图片字段：上传按钮 + 预览 + URL 输入（类目封面/专题海报/Hero 共用）
export function ImageInput({ value, onChange, label, hint }: any) {
  return (
    <div className="space-y-1.5">
      {label && <div className="text-sm">{label}</div>}
      {value ? <img src={value} alt="" className="h-24 w-full max-w-xs rounded-xl border object-cover bg-gray-50" />
        : <div className="flex h-24 w-full max-w-xs items-center justify-center rounded-xl border border-dashed text-xs text-gray-400">暂无图片（前台用商品图/渐变兜底）</div>}
      <div className="flex gap-2 items-center">
        <input className={input} placeholder="图片 URL（或点右侧上传）" value={value || ""} onChange={e => onChange(e.target.value)} />
        <UploadBtn accept="image/*" label="上传图片" onUrl={onChange} />
        {value && <button type="button" className="shrink-0 text-sm text-red-600" onClick={() => onChange("")}>清除</button>}
      </div>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
    </div>);
}
export function SimpleForm({ fields, action, url = "/api/admin", title, initial = {} }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(initial);
  return (
    <form className="border rounded-2xl p-4 space-y-3 bg-white" onSubmit={async e => {
      e.preventDefault(); const d = await callApi(url, { action, data: f }); if (d.ok) refreshKeepScroll(router);
    }}>
      {title && <div className="font-bold">{title}</div>}
      <div className="grid sm:grid-cols-2 gap-3">
        {fields.map((fd: any) => fd.type === "image" ? (
          <div key={fd.key} className="sm:col-span-2">
            <ImageInput label={fd.label} hint={fd.hint} value={f[fd.key] || ""} onChange={(v: string) => setF({ ...f, [fd.key]: v })} />
          </div>
        ) : fd.type === "select" ? (
          <select key={fd.key} className={input} value={f[fd.key] || fd.options[0]} onChange={e => setF({ ...f, [fd.key]: e.target.value })}>
            {fd.options.map((o: string) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : fd.type === "textarea" ? (
          <textarea key={fd.key} className={`${input} sm:col-span-2`} rows={3} placeholder={fd.label} value={f[fd.key] || ""} onChange={e => setF({ ...f, [fd.key]: e.target.value })} />
        ) : (
          <input key={fd.key} type={fd.type || "text"} step={fd.step} className={input} placeholder={fd.label} value={f[fd.key] || ""} onChange={e => setF({ ...f, [fd.key]: e.target.value })} />
        ))}
      </div>
      <button className="bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">保存</button>
    </form>
  );
}
export function OrderActions({ order }: any) {
  const router = useRouter();
  const [tracking, setTracking] = useState(order.trackingCode || "");
  const update = async (status: string) => {
    const d = await callApi("/api/admin", { action: "order.update", id: order.id, status, trackingCode: tracking });
    if (d.ok) refreshKeepScroll(router);
  };
  return (
    <div className="flex gap-2 flex-wrap items-center">
      <input value={tracking} onChange={e => setTracking(e.target.value)} placeholder="物流单号" className="border rounded-full px-3 py-1 text-sm w-36" />
      {order.status === "created" && <button onClick={() => update("paid")} className="text-sm bg-green-600 text-white rounded-full px-3 py-1">确认付款</button>}
      {(order.status === "paid" || order.status === "created") && <button onClick={() => update("shipped")} className="text-sm bg-brand text-white rounded-full px-3 py-1">发货</button>}
      {order.status === "shipped" && <button onClick={() => update("delivered")} className="text-sm bg-brand text-white rounded-full px-3 py-1">已送达</button>}
      {!["refunded", "cancelled"].includes(order.status) && <button onClick={() => confirm("确认退款？佣金将冲回") && update("refunded")} className="text-sm border border-red-300 text-red-600 rounded-full px-3 py-1">退款</button>}
    </div>
  );
}
export function CopyBtn({ text, label = "复制" }: any) {
  const [done, setDone] = useState(false);
  return <button type="button" className="text-sm border rounded-full px-3 py-1" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>{done ? "已复制 ✓" : label}</button>;
}

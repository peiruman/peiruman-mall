"use client";
import { useState } from "react";
import { callApi, CopyBtn } from "@/components/AdminUI";
export default function SharePack({ products }: { products: any[] }) {
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [pack, setPack] = useState<any>(null);
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-3">
      <div className="font-bold">一键分享素材包（WhatsApp / Facebook 直达，Instagram / TikTok 复制文案发布）</div>
      <div className="flex gap-2 flex-wrap">
        <select value={productId} onChange={e => setProductId(e.target.value)} className="border rounded-full px-4 py-2 text-sm flex-1 min-w-[200px]">
          {products.map(p => <option key={p.id} value={p.id}>{p.nameZh} / {p.namePt}</option>)}
        </select>
        <button className="bg-brand text-white font-bold px-5 py-2 rounded-full text-sm" onClick={async () => {
          const d = await callApi("/api/marketing", { action: "share-pack", productId });
          if (d.ok) setPack(d);
        }}>生成分享包</button>
      </div>
      {pack && <div className="text-sm space-y-2 bg-cream rounded-2xl p-4">
        <p>{pack.text}</p>
        <p className="break-all text-brand">{pack.links.url}</p>
        <div className="flex gap-2 flex-wrap">
          <a href={pack.links.whatsapp} target="_blank" className="bg-green-500 text-white font-bold px-4 py-2 rounded-full">WhatsApp 分享</a>
          <a href={pack.links.facebook} target="_blank" className="bg-blue-600 text-white font-bold px-4 py-2 rounded-full">Facebook 分享</a>
          <CopyBtn text={`${pack.text} ${pack.links.url}`} label="复制文案+链接（IG/TikTok）" />
        </div>
        <p className="text-xs text-gray-500">{pack.note}</p>
      </div>}
    </section>
  );
}

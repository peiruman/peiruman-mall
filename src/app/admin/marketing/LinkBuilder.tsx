"use client";
// 推广链接生成器：?loja=代理slug（佣金归因）+ utm_source/medium/campaign（渠道统计）。
// 与前台归因逻辑对齐：产品页读 ?loja= 归因代理；utm_source 写入 LinkClick 与订单 channel。
import { useMemo, useState } from "react";
import { CopyBtn } from "@/components/AdminUI";

const CHANNELS = ["whatsapp", "instagram", "facebook", "tiktok", "google", "direct"];

export default function LinkBuilder({ products, agents }: { products: any[]; agents: any[] }) {
  const [target, setTarget] = useState("home"); // home | product | store
  const [productSlug, setProductSlug] = useState(products[0]?.slug || "");
  const [agentSlug, setAgentSlug] = useState("");
  const [channel, setChannel] = useState("whatsapp");
  const [medium, setMedium] = useState("share");
  const [campaign, setCampaign] = useState("");
  const url = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const path = target === "product" && productSlug ? `/produto/${productSlug}`
      : target === "store" && agentSlug ? `/loja/${agentSlug}` : "/";
    const u = new URL(origin + path);
    if (agentSlug && target !== "store") u.searchParams.set("loja", agentSlug);
    u.searchParams.set("utm_source", channel);
    if (medium.trim()) u.searchParams.set("utm_medium", medium.trim());
    if (campaign.trim()) u.searchParams.set("utm_campaign", campaign.trim());
    return u.toString();
  }, [target, productSlug, agentSlug, channel, medium, campaign]);
  const sel = "border rounded-full px-4 py-2 text-sm bg-white";
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-3">
      <div className="font-bold">🔗 推广链接生成器（UTM + 代理归因）</div>
      <p className="text-sm text-gray-500">选落地页、代理与渠道生成链接：<code>?loja=</code> 决定订单佣金归哪个代理，<code>utm_source</code> 计入下方渠道点击与订单来源统计。发给代理/达人或投广告时每渠道一条链接，效果才能分开看。</p>
      <div className="flex gap-2 flex-wrap">
        <select value={target} onChange={e => setTarget(e.target.value)} className={sel}>
          <option value="home">首页</option><option value="product">产品页</option><option value="store">代理店铺页</option>
        </select>
        {target === "product" && <select value={productSlug} onChange={e => setProductSlug(e.target.value)} className={`${sel} flex-1 min-w-[200px]`}>
          {products.map(p => <option key={p.id} value={p.slug}>{p.nameZh} / {p.namePt}</option>)}</select>}
        <select value={agentSlug} onChange={e => setAgentSlug(e.target.value)} className={sel}>
          <option value="">不归因代理（官网自营）</option>
          {agents.map(a => <option key={a.slug} value={a.slug}>代理：{a.storeName}（{a.slug}）</option>)}
        </select>
        <select value={channel} onChange={e => setChannel(e.target.value)} className={sel}>
          {CHANNELS.map(c => <option key={c} value={c}>渠道 {c}</option>)}
        </select>
        <input value={medium} onChange={e => setMedium(e.target.value)} placeholder="utm_medium（如 share/cpc）" className={sel} />
        <input value={campaign} onChange={e => setCampaign(e.target.value)} placeholder="utm_campaign（如 12-12大促）" className={sel} />
      </div>
      {target === "store" && !agentSlug && <p className="text-sm text-amber-700">选代理店铺页时请先选代理，否则链接指向首页。</p>}
      <div className="flex gap-2 flex-wrap items-center bg-cream rounded-2xl px-4 py-3">
        <code className="text-sm break-all flex-1 min-w-[240px]">{url}</code>
        <CopyBtn text={url} label="复制链接" />
        <a href={url} target="_blank" className="border rounded-full px-4 py-1.5 text-sm font-bold bg-white">预览 ↗</a>
      </div>
    </section>
  );
}

"use client";
// 巴西节日大促模板库：自动算当年日期，一键创建（活动+券+横幅+文案），商家改折扣后启用
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";
import { FESTIVALS, festivalPeriod } from "@/lib/festivals";

export default function FestivalLibrary({ created }: { created: string[] }) {
  const router = useRouter();
  const year = new Date().getFullYear();
  const [edits, setEdits] = useState<Record<string, any>>({});
  const [msg, setMsg] = useState("");
  const fmt = (d: Date) => d.toLocaleDateString("pt-BR");
  return (
    <section className="border rounded-2xl bg-cream p-4 space-y-3">
      <div><h2 className="font-black text-lg">🎉 巴西节日大促模板库</h2>
        <p className="text-sm text-gray-500">日期按巴西规则自动计算（父亲节8月第二周日、母亲节5月第二周日、黑五11月第四周五、狂欢节/复活节按教会历）。一键创建活动+优惠券+首页横幅+推广文案，改好折扣点启用；代理可在其后台同步参加并自设加码。</p></div>
      {msg && <p className="text-green-800 bg-green-50 border border-green-200 rounded-xl px-3 py-2 text-sm">{msg}</p>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {FESTIVALS.map(t => {
          const { day, start, end } = festivalPeriod(t, year);
          const key = `${t.key}-${year}`; const isCreated = created.includes(key);
          const e = edits[t.key] || {};
          return (
            <div key={t.key} className="border rounded-2xl bg-white p-4 text-sm space-y-2">
              <div className="flex items-center gap-2"><span className="text-2xl">{t.emoji}</span>
                <div><b>{t.nameZh}</b><div className="text-gray-500 text-xs">{t.namePt} · {fmt(day)}</div></div>
                {isCreated && <span className="ml-auto bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5 rounded-full">已创建</span>}</div>
              <div className="text-gray-500 text-xs">活动期 {fmt(start)} ~ {fmt(end)} · {t.play === "flash" ? `直降 ${Math.round(t.discount * 100)}%` : `满 R$${t.threshold} 减 R$${t.discount}`} · 券 {t.couponPercent}%</div>
              <div className="text-xs bg-gray-50 rounded-xl p-2">{t.bannerPt}<br />{t.bannerZh}</div>
              <div className="flex gap-2 flex-wrap items-end">
                <label className="text-xs">{t.play === "flash" ? "直降率(0.4=40%)" : "减额 R$"}
                  <input type="number" step="0.01" placeholder={String(t.discount)} value={e.discount || ""}
                    onChange={ev => setEdits({ ...edits, [t.key]: { ...e, discount: ev.target.value } })}
                    className="block border rounded-xl px-2 py-1.5 w-24 mt-0.5" /></label>
                {t.play === "full_reduction" && <label className="text-xs">门槛 R$
                  <input type="number" placeholder={String(t.threshold)} value={e.threshold || ""}
                    onChange={ev => setEdits({ ...edits, [t.key]: { ...e, threshold: ev.target.value } })}
                    className="block border rounded-xl px-2 py-1.5 w-24 mt-0.5" /></label>}
                <label className="text-xs">券 %
                  <input type="number" placeholder={String(t.couponPercent)} value={e.couponPercent || ""}
                    onChange={ev => setEdits({ ...edits, [t.key]: { ...e, couponPercent: ev.target.value } })}
                    className="block border rounded-xl px-2 py-1.5 w-20 mt-0.5" /></label>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button className="bg-brand text-white font-bold rounded-full px-4 py-1.5" onClick={async () => {
                  const d = await callApi("/api/admin", { action: "festival.create", key: t.key, year, ...e });
                  if (d.ok) { setMsg(`${t.nameZh}已创建：活动期 ${fmt(new Date(d.startsAt))}~${fmt(new Date(d.endsAt))}，券码 ${d.couponCode}。点启用后生效。`); router.refresh(); }
                }}>一键创建</button>
                {isCreated && <>
                  <button className="border rounded-full px-4 py-1.5 font-bold bg-white" onClick={async () => {
                    const d = await callApi("/api/admin", { action: "festival.enable", festivalKey: key, enabled: true });
                    if (d.ok) { setMsg(`${t.nameZh}已启用：活动/券/首页横幅生效，代理可同步参加`); router.refresh(); } }}>启用</button>
                  <button className="border rounded-full px-4 py-1.5 bg-white" onClick={async () => {
                    const d = await callApi("/api/admin", { action: "festival.enable", festivalKey: key, enabled: false });
                    if (d.ok) { setMsg(`${t.nameZh}已停用`); router.refresh(); } }}>停用</button></>}
              </div>
            </div>);
        })}
      </div>
    </section>
  );
}
export function AgentFestivalJoin({ festivals, zh }: any) {
  const router = useRouter(); const [extra, setExtra] = useState<Record<string, string>>({}); const [msg, setMsg] = useState("");
  if (!festivals.length) return null;
  return (
    <section className="border rounded-2xl bg-cream p-4 space-y-3 text-sm">
      <h2 className="font-black">{zh ? "🎉 同步参加商家节日大促" : "🎉 Campanhas sazonais da loja"}</h2>
      {msg && <p className="text-green-800 bg-green-50 border border-green-200 rounded-xl px-3 py-2">{msg}</p>}
      {festivals.map((f: any) => (
        <div key={f.id} className="border rounded-2xl bg-white p-3 flex flex-wrap gap-2 items-center">
          <span className="flex-1"><b>{zh ? f.titleZh : f.titlePt}</b>
            <span className="text-gray-500"> · {f.type === "flash" ? `-${Math.round(f.discount * 100)}%` : `满${f.threshold}减${f.discount}`}
            {f.startsAt ? ` · ${new Date(f.startsAt).toLocaleDateString()}~${new Date(f.endsAt).toLocaleDateString()}` : ""}</span></span>
          <label className="text-xs">{zh ? (f.type === "flash" ? "我再加码(0.05=5%)" : "我再加码 R$") : "Extra"}
            <input type="number" step="0.01" value={extra[f.festivalKey] || ""} placeholder="0"
              onChange={e => setExtra({ ...extra, [f.festivalKey]: e.target.value })}
              className="block border rounded-xl px-2 py-1.5 w-24 mt-0.5" /></label>
          <button className="bg-brand text-white font-bold rounded-full px-4 py-2" onClick={async () => {
            const d = await callApi("/api/agent", { action: "festival.join", festivalKey: f.festivalKey, extraDiscount: extra[f.festivalKey] || 0 });
            if (d.ok) { setMsg(d.message); router.refresh(); } }}>{zh ? "同步参加" : "Participar"}</button>
        </div>))}
    </section>
  );
}

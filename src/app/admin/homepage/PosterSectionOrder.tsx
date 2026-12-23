"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
import { parseHomePosterHidden } from "@/lib/homeSections";

// 本周特惠显示开关。服饰/科技/户外专题已移除（与上方按品类逛重复），旧配置保留不报错。
export default function PosterSectionOrder({ initialHidden }: { initialOrder?: string; initialHidden?: string }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(() => parseHomePosterHidden(initialHidden).has("activity"));
  const [msg, setMsg] = useState("");
  const toggle = async () => {
    const next = !hidden;
    const set = parseHomePosterHidden(initialHidden);
    if (next) set.add("activity"); else set.delete("activity");
    const d = await callApi("/api/admin", { action: "settings.save", data: { homePosterHidden: [...set].join(",") } });
    if (d.ok) { setHidden(next); router.refresh(); }
    setMsg(d.ok ? "已保存，刷新首页即生效 ✓" : (d.error || "保存失败，请重试"));
  };
  return (
    <section className="border-2 border-black rounded-2xl p-4 bg-amber-50 space-y-2">
      <div className="font-bold">本周特惠显示</div>
      <p className="text-sm text-gray-600">专题区只保留本周特惠（海报 + 推荐商品）。服饰 / 科技 / 户外专题已移除，不再展示；类目入口在上方「按品类逛」。</p>
      <div className={`border rounded-xl bg-white px-3 py-2 flex items-center gap-2 text-sm ${hidden ? "opacity-50" : ""}`}>
        <span className="flex-1 font-bold">本周特惠海报 + 推荐商品{hidden && <span className="ml-2 text-xs text-red-600">已隐藏</span>}</span>
        <button type="button" onClick={toggle} className="border rounded-full px-3 py-1">{hidden ? "显示" : "隐藏"}</button>
      </div>
      {msg && <p className="text-sm text-green-700">{msg}</p>}
    </section>
  );
}

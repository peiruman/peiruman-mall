"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
import { HOME_SECTION_LABELS, parseHomeSectionOrder, type HomeSectionKey } from "@/lib/homeSections";

// 首页四个产品分区（新品/热销/内裤/袜子）的顺序，商家自己上下移动，保存后前台立即按新顺序显示。
export default function ProductSectionOrder({ initial }: { initial?: string }) {
  const router = useRouter();
  const [list, setList] = useState<HomeSectionKey[]>(() => parseHomeSectionOrder(initial));
  const [msg, setMsg] = useState("");
  const move = async (idx: number, dir: number) => {
    const next = [...list];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    setList(next);
    const d = await callApi("/api/admin", { action: "settings.save", data: { homeSectionOrder: next.join(",") } });
    setMsg(d.ok ? "已保存，刷新首页即按这个顺序 ✓" : (d.error || "保存失败，请重试"));
    if (d.ok) router.refresh();
  };
  return (
    <section className="border-2 border-black rounded-2xl p-4 bg-amber-50 space-y-2">
      <div className="font-bold">首页产品分区顺序（新品 / 热销 / 内裤 / 袜子）</div>
      <p className="text-sm text-gray-600">点「↑ 上移 / ↓ 下移」调整，保存后首页立即按这个顺序显示，不用改代码。</p>
      {list.map((key, idx) => (
        <div key={key} className="border rounded-xl bg-white px-3 py-2 flex items-center gap-2 text-sm">
          <span className="font-bold text-gray-400 w-6">{idx + 1}.</span>
          <span className="flex-1 font-bold">{HOME_SECTION_LABELS[key]}</span>
          <button type="button" disabled={idx === 0} onClick={() => move(idx, -1)}
            className="border rounded-full px-3 py-1 disabled:opacity-30">↑ 上移</button>
          <button type="button" disabled={idx === list.length - 1} onClick={() => move(idx, 1)}
            className="border rounded-full px-3 py-1 disabled:opacity-30">↓ 下移</button>
        </div>))}
      {msg && <p className="text-sm text-green-700">{msg}</p>}
    </section>
  );
}

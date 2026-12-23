"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
import { HOME_MODULE_LABELS, parseHomeModuleConfig, serializeHomeModuleConfig, type HomeModuleKey } from "@/lib/homeSections";

// 首页全部模块（主海报/品类入口/购物保障/商品选项卡/四大专题/代理/其他栏目/真人实拍/视频）
// 排序与显示隐藏，保存到 SiteSetting homeModuleConfig，前台立即生效。
export default function HomeModuleOrder({ initial, legacyOrder, legacyHidden }: { initial?: string; legacyOrder?: string; legacyHidden?: string }) {
  const router = useRouter();
  const [cfg, setCfg] = useState(() => parseHomeModuleConfig(initial, legacyOrder, legacyHidden));
  const [msg, setMsg] = useState("");
  const save = async (next: typeof cfg) => {
    setCfg(next);
    const d = await callApi("/api/admin", { action: "settings.save", data: { homeModuleConfig: serializeHomeModuleConfig(next) } });
    setMsg(d.ok ? "已保存，刷新首页即生效 ✓" : (d.error || "保存失败，请重试"));
    if (d.ok) router.refresh();
  };
  const move = (idx: number, dir: number) => {
    const order = [...cfg.order]; const j = idx + dir;
    if (j < 0 || j >= order.length) return;
    [order[idx], order[j]] = [order[j], order[idx]];
    save({ ...cfg, order });
  };
  const toggle = (key: HomeModuleKey) => {
    const hidden = cfg.hidden.includes(key) ? cfg.hidden.filter(k => k !== key) : [...cfg.hidden, key];
    save({ ...cfg, hidden });
  };
  return (
    <section className="border-2 border-black rounded-2xl p-4 bg-amber-50 space-y-2">
      <div className="font-bold">首页模块顺序与显示（全部模块）</div>
      <p className="text-sm text-gray-600">点「↑ 上移 / ↓ 下移」排序，点「隐藏 / 显示」控制前台是否展示，保存后首页立即生效。四大专题内部顺序在下方「专题顺序」里调；商品选项卡内部顺序在「首页产品分区顺序」里调；海报图片/文案在下方栏目管理里改。</p>
      {cfg.order.map((key, idx) => (
        <div key={key} className={`border rounded-xl bg-white px-3 py-2 flex items-center gap-2 text-sm ${cfg.hidden.includes(key) ? "opacity-50" : ""}`}>
          <span className="font-bold text-gray-400 w-6">{idx + 1}.</span>
          <span className="flex-1 font-bold">{HOME_MODULE_LABELS[key]}{cfg.hidden.includes(key) && <span className="ml-2 text-xs text-red-600">已隐藏</span>}</span>
          <button type="button" onClick={() => toggle(key)} className="border rounded-full px-3 py-1">{cfg.hidden.includes(key) ? "显示" : "隐藏"}</button>
          <button type="button" disabled={idx === 0} onClick={() => move(idx, -1)} className="border rounded-full px-3 py-1 disabled:opacity-30">↑ 上移</button>
          <button type="button" disabled={idx === cfg.order.length - 1} onClick={() => move(idx, 1)} className="border rounded-full px-3 py-1 disabled:opacity-30">↓ 下移</button>
        </div>))}
      {msg && <p className="text-sm text-green-700">{msg}</p>}
    </section>
  );
}

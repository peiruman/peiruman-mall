"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";

// 演示数据清理：只处理明确演示标记（DEMO- 订单 / demo 代理 / 示例产品下架），不碰真实数据
export default function DemoCleanup({ counts }: { counts: Record<string, number> }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <section className="border-2 border-amber-300 rounded-2xl p-4 bg-amber-50">
      <div className="font-bold mb-1">🧹 演示数据清理（正式运营前执行一次）</div>
      <p className="text-sm text-gray-600 mb-2">
        只清理明确的演示标记：DEMO- 演示订单（含佣金/评价/轨迹）、demo / demo-sub 演示代理（停用+失效会话）、
        示例产品下架（不删除，可在产品页重新上架改价）、演示点击与示例客户。真实订单/产品/代理不受影响。执行前请先备份。
      </p>
      <p className="text-sm mb-3">
        当前演示数据：订单 {counts.demoOrders} · 演示代理 {counts.demoAgents} · 在架示例产品 {counts.demoProducts} ·
        演示点击 {counts.demoClicks} · 示例客户 {counts.demoCustomers}
        {total === 0 && <span className="text-green-700 font-bold">（已清理干净 ✓）</span>}
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <input className="border rounded-xl px-3 py-2 text-sm bg-white" placeholder="输入 LIMPAR DEMO 确认"
          value={confirm} onChange={e => setConfirm(e.target.value)} />
        <button disabled={confirm.trim() !== "LIMPAR DEMO"}
          className="bg-amber-600 disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full text-sm"
          onClick={async () => {
            const d = await callApi("/api/admin", { action: "demo.cleanup", confirm });
            if (d.ok) { setMsg(`清理完成 ✓ ${JSON.stringify(d.result || {})}`); setConfirm(""); router.refresh(); }
          }}>清理演示数据</button>
        {msg && <span className="text-green-700 text-sm break-all">{msg}</span>}
      </div>
    </section>
  );
}

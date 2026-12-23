"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function ReviewAdmin({ items }: any) {
  const router = useRouter(); const [sel, setSel] = useState<string[]>([]); const [reply, setReply] = useState("");
  const act = async (action: string, ids: string[]) => {
    await fetch("/api/admin/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ids, reply }) });
    setSel([]); router.refresh();
  };
  const toggle = (id: string) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2 items-center border rounded-2xl p-3 bg-white">
      <button onClick={() => setSel(items.map((r: any) => r.id))} className="border rounded-full px-3 py-1.5 text-sm font-bold">全选</button>
      <button disabled={!sel.length} onClick={() => act("block", sel)} className="bg-red-600 text-white rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-40">批量屏蔽 ({sel.length})</button>
      <button disabled={!sel.length} onClick={() => act("restore", sel)} className="bg-emerald-700 text-white rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-40">批量恢复</button>
      <input value={reply} onChange={e => setReply(e.target.value)} placeholder="商家回复内容（选中后点回复）" className="border rounded-full px-3 py-1.5 text-sm flex-1 min-w-[200px]" />
    </div>
    {items.map((r: any) => <div key={r.id} className={`border rounded-2xl p-4 bg-white ${r.status === "blocked" ? "opacity-60 border-red-200" : ""}`}>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <input type="checkbox" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} />
        <span className="text-amber-500">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
        <b>{r.author}</b><span className="text-gray-400">{r.product?.nameZh || r.product?.namePt}</span>
        {r.pinned && <span className="bg-amber-100 text-amber-800 text-[11px] rounded-full px-2 py-0.5 font-bold">置顶</span>}
        {r.status === "blocked" && <span className="bg-red-100 text-red-700 text-[11px] rounded-full px-2 py-0.5 font-bold">已屏蔽</span>}
        <span className="text-xs text-gray-400">{r.orderCode || "种子评价"} · {r.agentSlug ? `代理 ${r.agentSlug}` : "官网"} · {new Date(r.createdAt).toLocaleDateString("pt-BR")}</span>
      </div>
      <p className="text-sm text-gray-600 mt-2">{r.comment}</p>
      {r.reply && <p className="text-sm bg-emerald-50 rounded-xl p-3 mt-2"><b>商家回复：</b>{r.reply}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        {r.status === "visible"
          ? <button onClick={() => act("block", [r.id])} className="border border-red-200 text-red-600 rounded-full px-3 py-1 text-sm font-bold">屏蔽</button>
          : <button onClick={() => act("restore", [r.id])} className="border border-emerald-200 text-emerald-700 rounded-full px-3 py-1 text-sm font-bold">恢复显示</button>}
        <button onClick={() => act(r.pinned ? "unpin" : "pin", [r.id])} className="border rounded-full px-3 py-1 text-sm font-bold">{r.pinned ? "取消置顶" : "置顶"}</button>
        <button onClick={() => act("reply", [r.id])} className="border rounded-full px-3 py-1 text-sm font-bold">回复</button>
      </div></div>)}
    {items.length === 0 && <div className="border rounded-2xl p-8 bg-white text-center text-gray-400">暂无评价</div>}
  </div>;
}

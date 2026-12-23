"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function FreightAdmin({ templates }: any) {
  const router = useRouter(); const [list, setList] = useState<any[]>(templates.map((t: any) => ({ ...t, rules: JSON.parse(t.rulesJson || "[]") })));
  const [msg, setMsg] = useState("");
  const upd = (i: number, patch: any) => setList(list.map((t, j) => j === i ? { ...t, ...patch } : t));
  const save = async (t: any) => {
    const r = await fetch("/api/admin/freight", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(t) });
    const d = await r.json(); setMsg(d.ok ? `✓ ${t.nameZh} 已保存，结账立即生效` : d.error); router.refresh();
  };
  const inp = "border rounded-lg px-2 py-1.5 text-sm bg-white";
  return <div className="space-y-4">
    {msg && <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 font-bold text-emerald-800">{msg}</div>}
    {list.map((t, i) => <section key={t.id || i} className="border rounded-3xl p-5 bg-white space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input className={`${inp} font-black`} value={t.nameZh} onChange={e => upd(i, { nameZh: e.target.value })} />
        <input className={inp} value={t.namePt} onChange={e => upd(i, { namePt: e.target.value })} />
        <span className="text-xs text-gray-400">key: {t.key}</span>
        <label className="text-sm ml-auto">满额包邮 R$ <input type="number" step="0.01" className={`${inp} w-24`} value={t.freeAbove} onChange={e => upd(i, { freeAbove: e.target.value })} /></label>
        <label className="text-sm">固定价 R$ <input type="number" step="0.01" placeholder="空=按地区" className={`${inp} w-24`} value={t.fixedPrice ?? ""} onChange={e => upd(i, { fixedPrice: e.target.value })} /></label>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-bold text-gray-500">地区规则（CEP 首位区间 · 首公斤价 · 续重每公斤）</div>
        {t.rules.map((r: any, j: number) => <div key={j} className="flex flex-wrap gap-2 items-center text-sm">
          CEP <input type="number" min={0} max={9} className={`${inp} w-16`} value={r.cepFrom} onChange={e => upd(i, { rules: t.rules.map((x: any, k: number) => k === j ? { ...x, cepFrom: Number(e.target.value) } : x) })} />
          – <input type="number" min={0} max={9} className={`${inp} w-16`} value={r.cepTo} onChange={e => upd(i, { rules: t.rules.map((x: any, k: number) => k === j ? { ...x, cepTo: Number(e.target.value) } : x) })} />
          首公斤 R$ <input type="number" step="0.01" className={`${inp} w-24`} value={r.basePrice} onChange={e => upd(i, { rules: t.rules.map((x: any, k: number) => k === j ? { ...x, basePrice: Number(e.target.value) } : x) })} />
          续重/kg R$ <input type="number" step="0.01" className={`${inp} w-24`} value={r.perKg} onChange={e => upd(i, { rules: t.rules.map((x: any, k: number) => k === j ? { ...x, perKg: Number(e.target.value) } : x) })} />
          <button className="text-red-500 font-bold" onClick={() => upd(i, { rules: t.rules.filter((_: any, k: number) => k !== j) })}>✕</button>
        </div>)}
        <button className="border rounded-full px-3 py-1 text-sm font-bold" onClick={() => upd(i, { rules: [...t.rules, { cepFrom: 0, cepTo: 9, basePrice: 19.9, perKg: 5 }] })}>＋ 添加地区规则</button>
      </div>
      <div className="flex flex-wrap gap-3 items-center text-sm">
        <label>代理订单运费
          <select className={`${inp} ml-2`} value={t.agentMode} onChange={e => upd(i, { agentMode: e.target.value })}>
            <option value="buyer">买家付运费</option><option value="agent_subsidy">代理补贴（佣金扣）</option><option value="free_above">满额包邮（代理门槛）</option>
          </select></label>
        {t.agentMode === "free_above" && <label>代理包邮门槛 R$ <input type="number" step="0.01" className={`${inp} w-24`} value={t.agentFreeAbove} onChange={e => upd(i, { agentFreeAbove: e.target.value })} /></label>}
        <button onClick={() => save(t)} className="ml-auto bg-emerald-700 text-white font-bold rounded-full px-5 py-2">保存模板</button>
      </div>
    </section>)}
    <button className="border-2 border-dashed rounded-3xl p-4 w-full font-bold text-emerald-800"
      onClick={() => setList([...list, { key: `frete-${Date.now() % 100000}`, namePt: "Novo frete", nameZh: "新运费模板", freeAbove: 99, fixedPrice: null, rules: [{ cepFrom: 0, cepTo: 9, basePrice: 19.9, perKg: 5 }], agentMode: "buyer", agentFreeAbove: 0 }])}>
      ＋ 新建运费模板</button>
  </div>;
}

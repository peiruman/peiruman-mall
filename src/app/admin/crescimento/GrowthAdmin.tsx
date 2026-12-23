"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { brl } from "@/lib/utils";

async function act(body: any) {
  const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || "Erro");
  return d;
}
const inp = "border rounded-xl px-3 py-2 text-sm bg-white";
const btn = "bg-black text-white text-sm font-bold px-4 py-2 rounded-full disabled:opacity-50";
const ghost = "border border-black text-sm font-bold px-3 py-1.5 rounded-full";
const card = "border rounded-2xl bg-white p-5 space-y-3";

export default function GrowthAdmin({ data }: any) {
  const router = useRouter();
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<any>({ customerName: "", customerEmail: "", customerPhone: "", discount: 0, note: "", items: [] });
  const [gift, setGift] = useState<any>({ amount: 50, recipientName: "", recipientEmail: "", message: "" });
  const [seg, setSeg] = useState<any>({ nameZh: "", namePt: "", minSpent: 0, minOrders: 0, tag: "", lastOrderDays: 0 });
  const [tagForm, setTagForm] = useState<any>({ email: "", tag: "" });
  const run = async (fn: () => Promise<any>, okMsg?: string) => {
    setBusy(true); setMsg("");
    try { const r = await fn(); setMsg(okMsg || r?.note || "✓ 完成"); router.refresh(); return r; }
    catch (e: any) { setMsg("⚠️ " + e.message); }
    finally { setBusy(false); }
  };
  const copy = (t: string) => { navigator.clipboard?.writeText(t); setMsg("✓ 链接已复制"); };

  return <div className="space-y-6">
    {msg && <p className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 text-sm">{msg}</p>}

    <section className={card}>
      <h2 className="font-black uppercase">🛒 弃购购物车挽回 <span className="text-xs text-gray-400 font-normal">结账填邮箱/电话未下单自动记录，邮件+WhatsApp 链接挽回</span></h2>
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
        <thead><tr className="text-left text-gray-400 border-b">{["客户", "商品", "金额", "状态", "提醒", "操作"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{data.abandoned.map((a: any) => <tr key={a.id} className="border-b last:border-0">
          <td className="p-2">{a.name}<br /><span className="text-gray-500">{a.email} {a.phone}</span></td>
          <td className="p-2">{JSON.parse(a.itemsJson || "[]").map((i: any) => `${i.qty}x ${i.name}`).join(", ")}</td>
          <td className="p-2 font-bold">{brl(a.subtotal)}</td>
          <td className="p-2">{a.status}{a.recoveredOrderCode ? ` → ${a.recoveredOrderCode}` : ""}</td>
          <td className="p-2">{a.remindCount}次</td>
          <td className="p-2 space-x-2 whitespace-nowrap">
            {["open", "reminded"].includes(a.status) && <>
              <button disabled={busy} className={ghost} onClick={() => run(async () => {
                const r = await act({ action: "abandoned.remind", id: a.id });
                if (r.waLink) window.open(r.waLink, "_blank"); copy(r.link); return r; }, "✓ 挽回已发送/链接已复制")}>挽回</button>
              <button disabled={busy} className={ghost} onClick={() => run(() => act({ action: "abandoned.expire", id: a.id }))}>失效</button></>}
          </td></tr>)}
          {!data.abandoned.length && <tr><td colSpan={6} className="p-6 text-center text-gray-400">暂无弃购记录</td></tr>}
        </tbody></table></div>
    </section>

    <section className={card}>
      <h2 className="font-black uppercase">🧾 草稿订单 <span className="text-xs text-gray-400 font-normal">后台代下单，发付款链接给客户</span></h2>
      <div className="grid sm:grid-cols-4 gap-2">
        <input className={inp} placeholder="客户姓名" value={draft.customerName} onChange={e => setDraft({ ...draft, customerName: e.target.value })} />
        <input className={inp} placeholder="客户邮箱" value={draft.customerEmail} onChange={e => setDraft({ ...draft, customerEmail: e.target.value })} />
        <input className={inp} placeholder="WhatsApp" value={draft.customerPhone} onChange={e => setDraft({ ...draft, customerPhone: e.target.value })} />
        <input className={inp} type="number" placeholder="优惠 R$" value={draft.discount} onChange={e => setDraft({ ...draft, discount: e.target.value })} />
      </div>
      <div className="flex flex-wrap gap-2">
        {data.products.slice(0, 30).map((p: any) => {
          const inDraft = draft.items.find((i: any) => i.productId === p.id);
          return <button key={p.id} className={inDraft ? btn : ghost} onClick={() => setDraft({ ...draft,
            items: inDraft ? draft.items.filter((i: any) => i.productId !== p.id)
              : [...draft.items, { productId: p.id, qty: 1 }] })}>
            {p.nameZh || p.namePt} {brl(p.price)}{inDraft ? " ✓" : ""}</button>;
        })}
      </div>
      <button disabled={busy || !draft.items.length} className={btn}
        onClick={() => run(async () => { const r = await act({ action: "draft.create", data: draft });
          setDraft({ ...draft, items: [] }); return r; }, "✓ 草稿已创建，点发送付款链接")}>创建草稿订单（{draft.items.length}件）</button>
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
        <thead><tr className="text-left text-gray-400 border-b">{["草稿号", "客户", "商品", "金额", "状态", "操作"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{data.drafts.map((d: any) => <tr key={d.id} className="border-b last:border-0">
          <td className="p-2 font-bold">{d.code}</td>
          <td className="p-2">{d.customerName}<br /><span className="text-gray-500">{d.customerEmail} {d.customerPhone}</span></td>
          <td className="p-2">{JSON.parse(d.itemsJson || "[]").map((i: any) => `${i.qty}x ${i.name}`).join(", ")}</td>
          <td className="p-2 font-bold">{brl(d.subtotal - d.discount)}</td>
          <td className="p-2">{d.status}{d.orderCode ? ` → ${d.orderCode}` : ""}</td>
          <td className="p-2 space-x-2 whitespace-nowrap">
            {["draft", "sent"].includes(d.status) && <>
              <button disabled={busy} className={ghost} onClick={() => run(async () => {
                const r = await act({ action: "draft.send", id: d.id });
                if (r.waLink) window.open(r.waLink, "_blank"); copy(r.link); return r; }, "✓ 付款链接已发送/复制")}>发付款链接</button>
              <button disabled={busy} className={ghost} onClick={() => run(() => act({ action: "draft.cancel", id: d.id }))}>取消</button></>}
          </td></tr>)}
          {!data.drafts.length && <tr><td colSpan={6} className="p-6 text-center text-gray-400">暂无草稿订单</td></tr>}
        </tbody></table></div>
    </section>

    <section className={card}>
      <h2 className="font-black uppercase">🎁 礼品卡 <span className="text-xs text-gray-400 font-normal">发行后结账页输入卡号抵扣，余额可分次用</span></h2>
      <div className="grid sm:grid-cols-5 gap-2">
        <input className={inp} type="number" placeholder="金额 R$" value={gift.amount} onChange={e => setGift({ ...gift, amount: e.target.value })} />
        <input className={inp} placeholder="收礼人姓名" value={gift.recipientName} onChange={e => setGift({ ...gift, recipientName: e.target.value })} />
        <input className={inp} placeholder="收礼人邮箱（发卡）" value={gift.recipientEmail} onChange={e => setGift({ ...gift, recipientEmail: e.target.value })} />
        <input className={inp} placeholder="留言" value={gift.message} onChange={e => setGift({ ...gift, message: e.target.value })} />
        <button disabled={busy} className={btn} onClick={() => run(async () => {
          const r = await act({ action: "giftCard.create", data: gift }); copy(r.card.code); return r;
        }, "✓ 礼品卡已发行，卡号已复制")}>发行礼品卡</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
        <thead><tr className="text-left text-gray-400 border-b">{["卡号", "收礼人", "余额/面额", "状态", "最近流水", "操作"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{data.giftCards.map((g: any) => <tr key={g.id} className="border-b last:border-0">
          <td className="p-2 font-mono font-bold">{g.code}</td>
          <td className="p-2">{g.recipientName}<br /><span className="text-gray-500">{g.recipientEmail}</span></td>
          <td className="p-2 font-bold">{brl(g.balance)} / {brl(g.initialBalance)}</td>
          <td className="p-2">{g.status}</td>
          <td className="p-2 text-gray-500">{(g.txs || []).map((t: any) => `${t.type} ${brl(t.amount)} ${t.ref}`).join("；")}</td>
          <td className="p-2 whitespace-nowrap"><button disabled={busy} className={ghost}
            onClick={() => run(() => act({ action: "giftCard.toggle", id: g.id }))}>{g.status === "active" ? "停用" : "启用"}</button></td>
        </tr>)}
          {!data.giftCards.length && <tr><td colSpan={6} className="p-6 text-center text-gray-400">暂无礼品卡</td></tr>}
        </tbody></table></div>
    </section>

    <section className={card}>
      <h2 className="font-black uppercase">👥 客户分群与标签</h2>
      <div className="grid sm:grid-cols-3 gap-2">
        <input className={inp} placeholder="客户邮箱" value={tagForm.email} onChange={e => setTagForm({ ...tagForm, email: e.target.value })} />
        <input className={inp} placeholder="标签（如 VIP/大客户/复购）" value={tagForm.tag} onChange={e => setTagForm({ ...tagForm, tag: e.target.value })} />
        <button disabled={busy} className={btn} onClick={() => run(() => act({ action: "customerTag.add", ...tagForm }), "✓ 标签已添加")}>给客户打标签</button>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {data.customers.filter((c: any) => c.tags?.length).map((c: any) => <span key={c.email} className="border rounded-full px-3 py-1">
          {c.email}：{c.tags.map((t: string) => <button key={t} title="点击删除标签" className="font-bold mx-1"
            onClick={() => run(() => act({ action: "customerTag.remove", email: c.email, tag: t }))}>{t} ✕</button>)}</span>)}
      </div>
      <div className="grid sm:grid-cols-6 gap-2">
        <input className={inp} placeholder="分群名（中）" value={seg.nameZh} onChange={e => setSeg({ ...seg, nameZh: e.target.value })} />
        <input className={inp} placeholder="Nome (PT)" value={seg.namePt} onChange={e => setSeg({ ...seg, namePt: e.target.value })} />
        <input className={inp} type="number" placeholder="累计消费≥R$" value={seg.minSpent} onChange={e => setSeg({ ...seg, minSpent: e.target.value })} />
        <input className={inp} type="number" placeholder="已付订单≥" value={seg.minOrders} onChange={e => setSeg({ ...seg, minOrders: e.target.value })} />
        <input className={inp} placeholder="含标签（可选）" value={seg.tag} onChange={e => setSeg({ ...seg, tag: e.target.value })} />
        <input className={inp} type="number" placeholder="最近下单天数内" value={seg.lastOrderDays} onChange={e => setSeg({ ...seg, lastOrderDays: e.target.value })} />
      </div>
      <button disabled={busy} className={btn} onClick={() => run(() => act({ action: "segment.save", data: seg }), "✓ 分群已保存")}>保存分群</button>
      <div className="space-y-2">{data.segments.map((s: any) => <div key={s.id} className="border rounded-xl p-3 text-sm flex flex-wrap gap-3 items-center">
        <b>{s.nameZh} / {s.namePt}</b>
        <span className="text-gray-500">消费≥{brl(s.minSpent)} · 订单≥{s.minOrders}{s.tag ? ` · 标签 ${s.tag}` : ""}{s.lastOrderDays ? ` · ${s.lastOrderDays}天内下单` : ""}</span>
        <span className="font-black">{s.memberCount} 人</span>
        <span className="text-gray-400 truncate max-w-md">{s.members.join(", ")}</span>
        <button disabled={busy} className={ghost} onClick={() => run(() => act({ action: "segment.delete", id: s.id }))}>删除</button>
      </div>)}</div>
    </section>

    <section className={card}>
      <h2 className="font-black uppercase">🤖 自动化规则 <span className="text-xs text-gray-400 font-normal">低库存提醒 / 高额订单标记 / 超时未付提醒；定时调用 /api/automation/run（x-cron-secret）或手动运行</span></h2>
      {data.rules.map((r: any) => <RuleRow key={r.key} rule={r} busy={busy} run={run} />)}
      <button disabled={busy} className={btn} onClick={() => run(async () => {
        const res = await act({ action: "automation.run" });
        return { note: `✓ 运行完成：低库存新提醒 ${res.result.lowStock} · 高额标记 ${res.result.highValue} · 未付提醒 ${res.result.unpaidReminded}` };
      })}>立即运行全部规则</button>
      <div className="text-sm space-y-1">{data.logs.map((l: any) => <p key={l.id} className="text-gray-600">
        <span className="text-gray-400">{new Date(l.createdAt).toLocaleString("pt-BR")}</span> [{l.ruleKey}] {l.detail}</p>)}
        {!data.logs.length && <p className="text-gray-400">暂无运行日志</p>}</div>
    </section>
  </div>;
}
function RuleRow({ rule, busy, run }: any) {
  const [enabled, setEnabled] = useState(rule.enabled);
  const [threshold, setThreshold] = useState(rule.threshold);
  const unit = rule.key === "low_stock" ? "件" : rule.key === "high_value" ? "R$" : "分钟";
  return <div className="border rounded-xl p-3 flex flex-wrap items-center gap-3 text-sm">
    <b className="min-w-40">{rule.nameZh} / {rule.namePt}</b>
    <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> 启用</label>
    <span>阈值 <input className="border rounded-lg px-2 py-1 w-24" type="number" value={threshold}
      onChange={e => setThreshold(e.target.value)} /> {unit}</span>
    <span className="text-gray-400">{rule.lastRunAt ? `上次运行 ${new Date(rule.lastRunAt).toLocaleString("pt-BR")}` : "未运行"}</span>
    <button disabled={busy} className={ghost} onClick={() => run(() =>
      act({ action: "automation.save", key: rule.key, enabled, threshold }), "✓ 规则已保存")}>保存</button>
  </div>;
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "./AdminUI";
import { toast } from "./Toast";

// 客户CRM会员管理：改邮箱 / 发验证·重置链接 / 设临时密码 / 禁用启用 / 查看订单
export default function CustomerEmailTools({ userId, email, emailVerified, disabled, mustChangePassword }:
  { userId: string; email: string; emailVerified: boolean; disabled?: boolean; mustChangePassword?: boolean }) {
  const router = useRouter();
  const [panel, setPanel] = useState<"" | "email" | "temp" | "orders">("");
  const [next, setNext] = useState(email);
  const [sendAfter, setSendAfter] = useState<"verify" | "reset" | "none">("verify");
  const [tempPw, setTempPw] = useState("");
  const [shownTemp, setShownTemp] = useState("");
  const [orders, setOrders] = useState<any[] | null>(null);
  const [busy, setBusy] = useState("");
  const btn = "text-xs font-bold border rounded-full px-2.5 py-1 bg-white hover:bg-neutral-100 disabled:opacity-40 whitespace-nowrap";
  const run = async (key: string, body: any, refresh = true) => {
    setBusy(key);
    const d = await callApi("/api/admin", body);
    setBusy("");
    if (d.ok) {
      toast(d.message || "✓ 已完成", d.mailOk === false ? false : true);
      if (refresh) { setPanel(""); refreshKeepScroll(router); }
    }
    return d;
  };
  const toggle = (p: typeof panel) => { setPanel(panel === p ? "" : p); setShownTemp(""); };
  return <div className="space-y-1.5 min-w-[190px]">
    <div className="flex flex-wrap gap-1">
      <button type="button" className={btn} disabled={!!busy} onClick={() => { setNext(email); toggle("email"); }}>✉️ 修改邮箱</button>
      {!emailVerified && <button type="button" className={btn} disabled={!!busy}
        onClick={() => run("verify", { action: "customer.sendVerify", userId })}>{busy === "verify" ? "发送中…" : "发验证链接"}</button>}
      <button type="button" className={btn} disabled={!!busy}
        onClick={() => { if (confirm(`把重置密码链接发到 ${email}？客户点链接自己设新密码。`)) run("reset", { action: "customer.sendReset", userId }); }}>
        {busy === "reset" ? "发送中…" : "发重置密码链接"}</button>
      <button type="button" className={btn} disabled={!!busy} onClick={() => toggle("temp")}>🔑 设临时密码</button>
      <button type="button" className={btn} disabled={!!busy} onClick={async () => {
        if (panel === "orders") { setPanel(""); return; }
        const d = await run("orders", { action: "customer.orders", userId }, false);
        if (d.ok) { setOrders(d.orders || []); setPanel("orders"); }
      }}>{busy === "orders" ? "加载中…" : "🧾 查看订单"}</button>
      {disabled
        ? <button type="button" className={`${btn} !border-emerald-600 text-emerald-700`} disabled={!!busy}
            onClick={() => { if (confirm(`启用会员 ${email}？启用后可正常登录下单。`)) run("enable", { action: "customer.setDisabled", userId, disabled: false }); }}>
            {busy === "enable" ? "处理中…" : "✅ 启用会员"}</button>
        : <button type="button" className={`${btn} !border-red-300 text-red-600`} disabled={!!busy}
            onClick={() => { const reason = prompt(`禁用会员 ${email}？禁用后不能登录/下单。\n请填写禁用原因（日志留痕）：`);
              if (reason?.trim()) run("disable", { action: "customer.setDisabled", userId, disabled: true, reason: reason.trim() }); }}>
            {busy === "disable" ? "处理中…" : "🚫 禁用会员"}</button>}
    </div>
    {mustChangePassword && <div className="text-[11px] text-amber-700">⚠️ 该会员下次登录须先改密码</div>}
    {panel === "email" && <form className="border rounded-xl p-2 space-y-2 bg-neutral-50" onSubmit={async e => {
      e.preventDefault();
      const target = next.trim().toLowerCase();
      if (!confirm(`把客户邮箱从 ${email} 改为 ${target}？\n改后标记为未验证，旧登录会话和旧验证/重置链接失效。`)) return;
      await run("save", { action: "customer.emailUpdate", userId, email: target, sendAfter });
    }}>
      <input required type="email" value={next} onChange={e => setNext(e.target.value)} placeholder="新邮箱"
        className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white" />
      <label className="block text-xs text-gray-500">保存后发送
        <select value={sendAfter} onChange={e => setSendAfter(e.target.value as any)} className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm bg-white">
          <option value="verify">验证邮箱链接（推荐）</option>
          <option value="reset">重置密码链接</option>
          <option value="none">不发送</option>
        </select></label>
      <div className="flex gap-1">
        <button disabled={!!busy} className="text-xs font-bold rounded-full px-3 py-1.5 bg-emerald-700 text-white disabled:opacity-40">{busy === "save" ? "保存中…" : "保存新邮箱"}</button>
        <button type="button" className={btn} onClick={() => setPanel("")}>取消</button>
      </div>
    </form>}
    {panel === "temp" && <form className="border rounded-xl p-2 space-y-2 bg-neutral-50" onSubmit={async e => {
      e.preventDefault();
      if (!confirm(`给 ${email} 设置临时密码？旧密码立即失效，客户登录后必须先改密码。`)) return;
      const d = await run("temp", { action: "customer.tempPassword", userId, password: tempPw.trim() || undefined }, false);
      if (d.ok) { setShownTemp(d.tempPassword || ""); setTempPw(""); refreshKeepScroll(router); }
    }}>
      <input type="text" value={tempPw} onChange={e => setTempPw(e.target.value)} placeholder="临时密码（留空自动生成，≥8位含字母+数字）"
        className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white" autoComplete="off" />
      <div className="flex gap-1">
        <button disabled={!!busy} className="text-xs font-bold rounded-full px-3 py-1.5 bg-emerald-700 text-white disabled:opacity-40">{busy === "temp" ? "设置中…" : "设置临时密码"}</button>
        <button type="button" className={btn} onClick={() => setPanel("")}>取消</button>
      </div>
      {shownTemp && <div className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-2">
        临时密码：<b className="select-all">{shownTemp}</b>
        <div className="text-xs text-gray-500 mt-1">只显示这一次，告诉客户后让他登录并立即改密码。</div></div>}
    </form>}
    {panel === "orders" && <div className="border rounded-xl p-2 bg-neutral-50 space-y-1.5 max-h-64 overflow-y-auto">
      {!orders?.length && <div className="text-sm text-gray-400">该会员暂无订单</div>}
      {orders?.map((o: any) => <a key={o.code} href={`/admin/pedidos?q=${encodeURIComponent(o.code)}`}
        className="block bg-white border rounded-lg px-2 py-1.5 text-xs hover:ring-1 hover:ring-emerald-500">
        <b>{o.code}</b> · R$ {Number(o.total).toFixed(2)} · {o.status}/{o.paymentStatus}
        <span className="text-gray-400"> · {new Date(o.createdAt).toLocaleDateString("pt-BR")}</span>
        {!!o.items?.length && <span className="block text-gray-500 truncate">{o.items.map((i: any) => `${i.name}×${i.qty}`).join("、")}</span>}
      </a>)}
    </div>}
  </div>;
}

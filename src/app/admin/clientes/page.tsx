import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { requirePermission } from "@/lib/adminGuard";
import { CHANNELS, channelLabel } from "@/lib/pricing";
import CustomerEmailTools from "@/components/CustomerEmailTools";
import { getCurrentUser } from "@/lib/auth";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";
export default async function AdminClientes({ searchParams }: any) {
  await requirePermission("support"); // 服务端权限守卫：无 support 权限不查数据、跳回看板
  const me: any = await getCurrentUser();
  const canEditEmail = !!me && (!me.adminRole || me.adminRole === "super" || me.adminRole === "support"
    || (() => { try { return JSON.parse(me.permissionsJson || "[]").includes("support"); } catch { return false; } })());
  const q = (searchParams?.q || "").toLowerCase();
  const repeatOnly = searchParams?.repeat === "1";
  const source = searchParams?.source || ""; // agent | self | 渠道名
  const [orders, members, abandoned] = await Promise.all([
    db.order.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } }), // 升序：首单决定来源推导
    db.user.findMany({ where: { role: "customer" }, select: { id: true, email: true, createdAt: true, document: true, name: true, emailVerifiedAt: true, disabledAt: true, disabledReason: true, mustChangePassword: true } }),
    db.abandonedCart.findMany({ select: { status: true, subtotal: true } })]);
  for (const m of members) (m as any).document = plainSensitive(m.document, SENSITIVE_CONTEXTS.userDocument) || null; // 解密供脱敏展示/搜索
  const memberByEmail = new Map(members.map(m => [m.email.toLowerCase(), m]));
  const map = new Map<string, any>();
  for (const o of orders) {
    const key = (o.customerEmail || o.customerPhone || o.customerName).toLowerCase();
    // User 表无来源字段：来源由首单 channel + agentSlug 推导（标注推导，非注册来源）
    const c = map.get(key) || { name: o.customerName, email: o.customerEmail, phone: o.customerPhone || "", orders: 0, paid: 0, spent: 0, last: o.createdAt, agents: new Set(),
      firstChannel: o.channel || "direct", firstAgent: o.agentSlug || "", channels: new Set() };
    c.orders++; c.last = o.createdAt;
    if (["paid", "shipped", "delivered"].includes(o.status)) { c.paid++; c.spent += o.total; }
    if (o.agentSlug) c.agents.add(o.agentSlug);
    c.channels.add(o.channel || "direct");
    map.set(key, c);
  }
  for (const c of map.values()) { const m = memberByEmail.get((c.email || "").toLowerCase());
    if (m) { c.userId = m.id; c.emailVerified = !!m.emailVerifiedAt; c.document = m.document || ""; c.disabled = !!m.disabledAt; c.disabledReason = m.disabledReason || ""; c.mustChangePassword = !!m.mustChangePassword; } }
  const all = [...map.values()].sort((a, b) => b.spent - a.spent);
  let list = all;
  if (q) { const qd = q.replace(/\D/g, ""); list = list.filter(c => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q) || (qd.length >= 4 && (memberByEmail.get((c.email || "").toLowerCase())?.document || "").includes(qd))); }
  if (repeatOnly) list = list.filter(c => c.paid >= 2);
  if (source === "agent") list = list.filter(c => c.agents.size > 0);
  else if (source === "self") list = list.filter(c => c.agents.size === 0);
  else if (source) list = list.filter(c => c.firstChannel === source);
  if (q) { const qd = q.replace(/\D/g, ""); for (const m of members)
    if ((`${m.name || ""} ${m.email}`.toLowerCase().includes(q) || (qd.length >= 4 && (m.document || "").includes(qd)))
      && !list.some(c => (c.email || "").toLowerCase() === m.email.toLowerCase()))
    list.push({ name: m.name || "注册会员", email: m.email, phone: "", orders: 0, paid: 0, spent: 0, last: m.createdAt, agents: new Set(), firstChannel: "direct", firstAgent: "", channels: new Set(), userId: m.id, emailVerified: !!m.emailVerifiedAt, document: m.document || "", disabled: !!m.disabledAt, disabledReason: m.disabledReason || "", mustChangePassword: !!m.mustChangePassword }); }
  const repeat = all.filter(c => c.paid >= 2).length;
  const paidCustomers = all.filter(c => c.paid >= 1).length;
  const memberEmails = new Set(all.map(c => (c.email || "").toLowerCase()));
  const membersNoOrder = members.filter(m => !memberEmails.has(m.email.toLowerCase())).length;
  const cartOpen = abandoned.filter(a => ["open", "reminded"].includes(a.status));
  const cartRecovered = abandoned.filter(a => a.status === "recovered").length;
  const chip = (label: string, params: Record<string, string>, active: boolean) => {
    const sp = new URLSearchParams({ ...(searchParams?.q ? { q: searchParams.q } : {}), ...params });
    return <a key={label} href={`/admin/clientes?${sp}`} className={`px-3 py-1.5 rounded-full text-sm font-bold border ${active ? "bg-emerald-700 text-white" : "bg-white"}`}>{label}</a>;
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-black">🧑‍🤝‍🧑 客户 CRM</h1><a href="/api/admin/export?type=customers" download title="导出注册客户 CSV（最多5000，证件号只留后4位）" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">⬇️ 导出CSV</a></div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {[["下单客户总数", all.length], ["复购客户（已付≥2单）", `${repeat} · 复购率 ${paidCustomers ? Math.round(repeat / paidCustomers * 100) : 0}%`],
        ["注册会员", `${members.length}（未下单 ${membersNoOrder}）`],
        ["累计消费", brl(all.reduce((s, c) => s + c.spent, 0))],
        ["客单价", brl(all.reduce((s, c) => s + c.spent, 0) / Math.max(1, all.reduce((s, c) => s + c.paid, 0)))],
        ["🛒 弃购待挽回", `${cartOpen.length} · ${brl(cartOpen.reduce((s, a) => s + a.subtotal, 0))}（已挽回 ${cartRecovered}）`]].map(([k, v]) =>
        <div key={k as string} className="border rounded-2xl p-4 bg-white"><div className="text-xs text-gray-400">{k}</div><div className="mt-1 text-xl font-black text-emerald-800">{v}</div></div>)}
    </div>
    <div className="flex flex-wrap gap-2 items-center">
      {chip("全部客户", {}, !repeatOnly && !source)}
      {chip("🔁 只看复购", { repeat: "1" }, repeatOnly)}
      {chip("代理来源", { source: "agent" }, source === "agent")}
      {chip("官网自营", { source: "self" }, source === "self")}
      {CHANNELS.map(ch => chip(channelLabel(ch, true), { source: ch }, source === ch))}
      <a href="/admin/crescimento" className="ml-auto text-sm font-bold text-emerald-700">🛒 购物车挽回（弃购列表/提醒）→</a>
    </div>
    <form className="flex gap-2"><input name="q" defaultValue={searchParams?.q || ""} placeholder="搜索姓名/邮箱/电话/CPF/CNPJ" className="border rounded-full px-4 py-2 flex-1 bg-white" />
      {repeatOnly && <input type="hidden" name="repeat" value="1" />}{source && <input type="hidden" name="source" value={source} />}
      <button className="bg-emerald-700 text-white font-bold rounded-full px-5">搜索</button></form>
    <p className="text-xs text-gray-400">来源为推导值：会员表无注册来源字段，按客户首单的渠道（channel）与归因代理（agentSlug）推导；当前筛选显示 {list.length} / {all.length} 位客户。</p>
    <div className="border rounded-2xl bg-white overflow-x-auto"><table className="w-full text-sm min-w-[760px]">
      <thead><tr className="text-left text-gray-400 border-b">{["客户", "联系方式", "订单/已付", "累计消费", "来源（首单推导）", "最近下单", "操作"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
      <tbody>{list.map((c, i) => <tr key={i} className="border-b last:border-0">
        <td className="p-3 font-bold">{c.name}{c.paid >= 2 && <span className="ml-2 text-[11px] bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">🔁 复购 {c.paid} 单</span>}
          {memberByEmail.has((c.email || "").toLowerCase()) && <span className="ml-2 text-[11px] bg-emerald-100 text-emerald-800 rounded-full px-2 py-0.5">注册会员</span>}
          {c.disabled && <span className="ml-2 text-[11px] bg-red-600 text-white rounded-full px-2 py-0.5" title={c.disabledReason || ""}>🚫 已禁用{c.disabledReason ? `：${c.disabledReason}` : ""}</span>}</td>
        <td className="p-3 text-gray-500">{c.email}{c.userId && (c.emailVerified
          ? <span className="ml-1 text-[11px] bg-emerald-100 text-emerald-800 rounded-full px-1.5 py-0.5">邮箱已验证</span>
          : <span className="ml-1 text-[11px] bg-red-100 text-red-700 rounded-full px-1.5 py-0.5">邮箱未验证</span>)}
          <br />{c.phone}{c.document && <span className="block text-xs">CPF/CNPJ ***{String(c.document).slice(-4)}</span>}</td>
        <td className="p-3">{c.orders} / {c.paid}</td><td className="p-3 font-black text-emerald-800">{brl(c.spent)}</td>
        <td className="p-3">{channelLabel(c.firstChannel, true)} · {c.firstAgent ? `代理 ${c.firstAgent}` : "官网"}
          {c.agents.size > 1 && <span className="text-gray-400">（另在 {[...c.agents].filter(a => a !== c.firstAgent).join(", ")} 下过单）</span>}</td>
        <td className="p-3 text-gray-500">{new Date(c.last).toLocaleDateString("pt-BR")}</td>
        <td className="p-3"><div className="space-y-1.5">{c.phone && <a className="font-bold text-emerald-700 block" target="_blank" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`}>WhatsApp ↗</a>}
          {c.userId && canEditEmail && <CustomerEmailTools userId={c.userId} email={c.email} emailVerified={!!c.emailVerified} disabled={!!c.disabled} mustChangePassword={!!c.mustChangePassword} />}
          {c.userId && !canEditEmail && <span className="text-xs text-gray-400">会员管理需超管/客服权限</span>}</div></td></tr>)}
        {list.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-gray-400">暂无客户</td></tr>}</tbody></table></div>
  </div>;
}

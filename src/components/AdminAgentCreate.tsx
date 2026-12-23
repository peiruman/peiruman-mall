"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, refreshKeepScroll } from "./AdminUI";
import { toast } from "./Toast";

const input = "w-full border rounded-xl px-3 py-2 text-sm";
const LEVEL_COMMISSION: Record<string, string> = { bronze: "10", silver: "18", gold: "25" };

// 商家手动创建代理账号：创建即审核通过（实名+代理），生成店铺链接，代理首次登录强制改初始密码
export default function AdminAgentCreate() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [f, setF] = useState({ name: "", email: "", phone: "", documentType: "cpf", document: "",
    storeName: "", slug: "", password: "", level: "bronze", commissionRate: LEVEL_COMMISSION.bronze });
  const set = (k: string, v: string) => setF(prev => ({ ...prev, [k]: v }));

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)}
      className="bg-brand text-white font-bold rounded-full px-4 py-2 text-sm">＋ 手动创建代理账号</button>
  );

  return (
    <form className="border-2 border-brand/30 rounded-2xl p-4 space-y-3 bg-white" onSubmit={async e => {
      e.preventDefault(); if (busy) return; setBusy(true); setDone(null);
      const d = await callApi("/api/admin", { action: "agent.create", data: f });
      setBusy(false);
      if (d.ok) {
        setDone({ ...d, email: f.email.trim().toLowerCase() });
        toast("代理账号创建成功，已审核通过 / Revendedor criado e aprovado", true);
        setF({ name: "", email: "", phone: "", documentType: "cpf", document: "", storeName: "", slug: "",
          password: "", level: "bronze", commissionRate: LEVEL_COMMISSION.bronze });
        refreshKeepScroll(router);
      }
    }}>
      <div className="flex items-center justify-between">
        <div className="font-bold">手动创建代理账号 <span className="text-xs font-normal text-gray-500">创建即审核通过（实名+代理），代理首次登录须修改初始密码</span></div>
        <button type="button" className="text-sm text-gray-400" onClick={() => setOpen(false)}>收起</button>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <input required className={input} placeholder="姓名 Nome completo *" value={f.name} onChange={e => set("name", e.target.value)} />
        <input required type="email" className={input} placeholder="登录邮箱 E-mail *" value={f.email} onChange={e => set("email", e.target.value)} />
        <input required className={input} placeholder="WhatsApp 手机（区号+号码）*" value={f.phone} onChange={e => set("phone", e.target.value)} />
        <div className="flex gap-2">
          <select className="border rounded-xl px-2 py-2 text-sm shrink-0" value={f.documentType} onChange={e => set("documentType", e.target.value)}>
            <option value="cpf">CPF</option><option value="cnpj">CNPJ</option>
          </select>
          <input required className={input} placeholder={f.documentType === "cpf" ? "CPF 号码 *" : "CNPJ 号码 *"}
            value={f.document} onChange={e => set("document", e.target.value)} />
        </div>
        <input className={input} placeholder="店铺名（可空，默认姓名）" value={f.storeName} onChange={e => set("storeName", e.target.value)} />
        <input className={input} placeholder="店铺链接 slug（可空自动生成）" value={f.slug} onChange={e => set("slug", e.target.value)} />
        <input required className={input} placeholder="初始密码（≥8位含字母+数字）*" value={f.password} onChange={e => set("password", e.target.value)} />
        <select className={input} value={f.level} onChange={e => { set("level", e.target.value); set("commissionRate", LEVEL_COMMISSION[e.target.value]); }}>
          <option value="bronze">青铜 Bronze</option><option value="silver">白银 Silver</option><option value="gold">黄金 Gold</option>
        </select>
        <div className="flex items-center gap-2">
          <input required type="number" min="0" max="90" step="0.5" className={input} placeholder="佣金 %"
            value={f.commissionRate} onChange={e => set("commissionRate", e.target.value)} />
          <span className="text-sm text-gray-500 shrink-0">% 佣金</span>
        </div>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={busy} className="bg-brand text-white font-bold rounded-full px-5 py-2 text-sm disabled:opacity-50">
          {busy ? "创建中…" : "创建并开通代理"}</button>
        <span className="text-xs text-gray-400">邮箱/CPF 一证一号，重复会报错；店铺链接 /loja/xxx 与三级域名自动生成。</span>
      </div>
      {done && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-sm space-y-1">
          <div className="font-bold text-green-800">✅ 创建成功，把下面信息发给代理：</div>
          <div>登录邮箱：<b>{done.email}</b>（初始密码即你刚填的，首次登录强制修改）</div>
          <div>店铺链接：<a className="text-brand underline" href={done.storePath} target="_blank" rel="noreferrer">{done.storePath}</a>
            <button type="button" className="ml-2 text-xs border rounded-full px-2 py-0.5"
              onClick={() => { navigator.clipboard?.writeText(location.origin + done.storePath); toast("已复制店铺链接", true); }}>复制</button></div>
          <div>三级域名：<span className="text-gray-600">{done.subdomainUrl}</span>（需泛域名解析生效后可用）</div>
        </div>
      )}
    </form>
  );
}

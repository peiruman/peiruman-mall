"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

function CopyBtn({ text, label = "复制" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button className="border rounded-full px-3 py-1 text-xs font-bold bg-white shrink-0"
    onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch {} }}>
    {done ? "✓ 已复制" : label}</button>;
}

export default function DomainForm({ settings }: { settings: Record<string, string> }) {
  const router = useRouter();
  const [domain, setDomain] = useState(settings.mainDomain || "");
  const [serverIp, setServerIp] = useState(settings.serverIp || "");
  const [cnameTarget, setCnameTarget] = useState(settings.cnameTarget || "");
  const [msg, setMsg] = useState("");
  const [check, setCheck] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const root = clean.replace(/^www\./, "");
  const siteUrl = clean ? `https://${clean}` : (settings.siteUrl || "");
  const input = "w-full border rounded-xl px-4 py-3 bg-white";
  const call = async (action: string) => {
    setBusy(action); setMsg("");
    const r = await fetch("/api/admin/domain", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, domain: clean, serverIp, cnameTarget }) });
    const d = await r.json().catch(() => ({}));
    setBusy("");
    if (!d.ok) { setMsg(d.error || "Erro"); return; }
    if (action === "domain.save") { setMsg("✅ 已保存，站点 URL 已同步到 SEO 与回调地址。"); router.refresh(); }
    if (action === "domain.check") { setCheck(d); router.refresh(); }
  };
  const dnsRows = clean ? [
    { type: "A", host: "@", value: serverIp || "你的服务器公网 IP（在下方填写）", ttl: "600" },
    { type: "CNAME", host: "www", value: cnameTarget || root, ttl: "600" },
    { type: "A", host: "www（无 CNAME 时二选一）", value: serverIp || "你的服务器公网 IP", ttl: "600" },
  ] : [];
  const callbacks = siteUrl ? [
    ["站点 URL（SEO/sitemap/分享）", siteUrl],
    ["Mercado Pago Webhook 回调", `${siteUrl}/api/payments/webhook`],
    ["Google 商品 Feed", `${siteUrl}/feed/google.xml`],
    ["Sitemap", `${siteUrl}/sitemap.xml`],
    ["代理店铺示例", `${siteUrl}/loja/demo`],
  ] : [];
  return (
    <div className="space-y-5">
      <section className="border rounded-3xl p-5 bg-white space-y-3">
        <h2 className="font-black text-lg">🌐 主域名</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="text-sm font-semibold">主域名
            <input className={`${input} mt-1`} placeholder="www.peiruman.com.br" value={domain} onChange={e => setDomain(e.target.value)} /></label>
          <label className="text-sm font-semibold">服务器公网 IP（A 记录指向）
            <input className={`${input} mt-1`} placeholder="如 203.0.113.10" value={serverIp} onChange={e => setServerIp(e.target.value)} /></label>
          <label className="text-sm font-semibold">CNAME 目标（云托管时填）
            <input className={`${input} mt-1`} placeholder="如 peiruman.vercel.app" value={cnameTarget} onChange={e => setCnameTarget(e.target.value)} /></label>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <button disabled={!!busy} onClick={() => call("domain.save")} className="bg-brand text-white font-bold px-6 py-3 rounded-full disabled:opacity-50">
            {busy === "domain.save" ? "保存中..." : "保存并同步站点 URL"}</button>
          <button disabled={!!busy || !clean} onClick={() => call("domain.check")} className="border-2 border-brand text-brand font-bold px-6 py-3 rounded-full disabled:opacity-50">
            {busy === "domain.check" ? "检测中..." : "🔍 检测 DNS 解析 + HTTPS"}</button>
          {settings.domainCheckedAt && <span className="text-xs text-gray-400">上次检测：{new Date(settings.domainCheckedAt).toLocaleString("zh-CN")}</span>}
        </div>
        {msg && <p className="text-sm font-semibold">{msg}</p>}
        <div className="flex gap-2 flex-wrap text-sm">
          <span className={`font-bold px-3 py-1 rounded-full ${settings.domainDnsStatus === "ok" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>
            DNS：{settings.domainDnsStatus === "ok" ? "✅ 解析正常" : "⏳ 待解析/未检测"}</span>
          <span className={`font-bold px-3 py-1 rounded-full ${settings.domainHttpsStatus === "active" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>
            HTTPS：{settings.domainHttpsStatus === "active" ? "🔒 证书生效" : "⏳ 未生效/未检测"}</span>
        </div>
      </section>

      {clean && <section className="border rounded-3xl p-5 bg-white">
        <h2 className="font-black text-lg">🧭 DNS 解析指引（到域名注册商处添加）</h2>
        <p className="text-sm text-gray-500 mt-1">在 Registro.br / Cloudflare / GoDaddy 等域名后台添加下面记录，生效通常 10 分钟–24 小时。www 用 CNAME 指向主域名或托管目标即可（与 www 的 A 记录二选一，不要同时加）。</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm border rounded-2xl overflow-hidden">
            <thead><tr className="bg-cream text-left"><th className="px-4 py-2.5">类型</th><th className="px-4 py-2.5">主机记录</th><th className="px-4 py-2.5">记录值</th><th className="px-4 py-2.5">TTL</th><th className="px-4 py-2.5"></th></tr></thead>
            <tbody>{dnsRows.map((r, i) => (
              <tr key={i} className="border-t">
                <td className="px-4 py-2.5 font-black">{r.type}</td>
                <td className="px-4 py-2.5 font-mono">{r.host}</td>
                <td className="px-4 py-2.5 font-mono break-all">{r.value}</td>
                <td className="px-4 py-2.5">{r.ttl}</td>
                <td className="px-4 py-2.5"><CopyBtn text={r.value} /></td>
              </tr>))}</tbody>
          </table>
        </div>
        <ol className="mt-4 text-sm text-gray-600 space-y-1 list-decimal list-inside">
          <li>添加解析后回到本页点「检测 DNS 解析 + HTTPS」；</li>
          <li>服务器/托管平台绑定域名 {clean} 与 {root}，开启自动 HTTPS 证书（Let&apos;s Encrypt / 平台自带）；</li>
          <li>HTTPS 生效后，把下方回调地址填到 Mercado Pago 等平台。</li>
        </ol>
      </section>}

      {check && <section className="border rounded-3xl p-5 bg-white text-sm space-y-1.5">
        <h2 className="font-black text-lg">🔍 检测结果 · {check.domain}</h2>
        <p>A 记录（{check.root}）：<b>{check.a.length ? check.a.join(", ") : "无"}</b>
          {check.expected.serverIp && <> · 期望 {check.expected.serverIp} {check.a.includes(check.expected.serverIp) ? "✅" : "❌ 不一致"}</>}</p>
        {check.aaaa.length > 0 && <p>AAAA：{check.aaaa.join(", ")}</p>}
        <p>CNAME：<b>{[...check.cname, ...check.wwwCname].join(", ") || "无"}</b></p>
        <p>DNS 状态：<b className={check.dnsOk ? "text-green-700" : "text-amber-700"}>{check.dnsOk ? "✅ 解析已指向本站" : "⏳ 尚未指向本站（刚改解析请等待生效）"}</b></p>
        <p>HTTPS：<b className={check.https?.ok ? "text-green-700" : "text-amber-700"}>
          {check.https?.ok ? `🔒 可访问（HTTP ${check.https.status}）` : `⏳ 未生效${check.https?.error ? `（${check.https.error}）` : ""}`}</b></p>
      </section>}

      {callbacks.length > 0 && <section className="border rounded-3xl p-5 bg-white">
        <h2 className="font-black text-lg">🔗 站点 URL 与回调地址（自动同步）</h2>
        <p className="text-sm text-gray-500 mt-1">保存主域名后，sitemap/robots/分享链接自动使用站点 URL；支付等平台回调填下面地址。</p>
        <div className="mt-3 space-y-2">
          {callbacks.map(([label, url]) => (
            <div key={label} className="flex items-center gap-2 text-sm border rounded-xl px-3 py-2 bg-cream/60">
              <span className="font-semibold shrink-0">{label}</span>
              <span className="flex-1 break-all font-mono text-xs">{url}</span>
              <CopyBtn text={url} />
            </div>))}
        </div>
      </section>}
    </div>
  );
}

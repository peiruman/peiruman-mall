"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, CopyBtn } from "@/components/AdminUI";
const input = "w-full border rounded-xl px-3 py-2 text-sm";
function Secret({ label, value, onChange, set }: any) {
  return <label className="text-sm">{label}
    <input type="password" autoComplete="off" className={input} value={value}
      placeholder={set ? "已配置（不回显，留空不改，填 CLEAR 清除）" : "未配置，粘贴密钥"}
      onChange={e => onChange(e.target.value)} /></label>;
}
export default function PaymentForm({ status }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>({ mpMode: status.mode,
    mpPixEnabled: status.pix ? "1" : "0", mpCardEnabled: status.card ? "1" : "0", mpBoletoEnabled: status.boleto ? "1" : "0",
    correiosEnabled: status.correiosEnabled ? "1" : "0", mpEnabled: status.enabled ? "1" : "0",
    ...Object.fromEntries((status.carriers || []).flatMap((c: any) => [
      [`carrier_${c.id}_enabled`, c.enabled ? "1" : "0"],
      [`carrier_${c.id}_template`, c.customTemplate || ""]])) });
  const [msg, setMsg] = useState("");
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const site = typeof location !== "undefined" ? location.origin : "";
  const webhook = `${site}/api/payments/webhook`;
  const save = async (action: string) => {
    const d = await callApi("/api/admin", { action, data: f });
    if (d.ok) { setMsg("已保存 ✓"); router.refresh(); }
  };
  const toggle = (k: string, label: string) => (
    <label className="flex items-center gap-2 text-sm border rounded-full px-4 py-2 cursor-pointer">
      <input type="checkbox" checked={f[k] === "1"} onChange={e => set(k, e.target.checked ? "1" : "0")} />{label}</label>);
  return (
    <div className="space-y-5">
      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold text-lg">💳 绑定收款方式：Mercado Pago（Pix / 信用卡分期 / boleto）</div>
        <div className={`rounded-2xl px-4 py-3 text-sm font-bold ${!status.hasToken ? "bg-amber-50 border border-amber-300 text-amber-900" : status.mode === "live" && status.enabled ? "bg-green-50 border border-green-300 text-green-900" : "bg-blue-50 border border-blue-300 text-blue-900"}`}>
          {!status.hasToken ? "🔴 当前状态：未绑定真实收款（演示模式，下单不会真实到账）"
            : !status.enabled ? "🟡 当前状态：已填密钥但收款已停用（启用开关关闭）"
            : status.mode === "live" ? "🟢 当前状态：正式收款中（Pix/分期/boleto 真实到账）"
            : "🔵 当前状态：已绑定（测试模式，不真实扣款，切正式后收款）"}
          {status.account?.email && <div className="font-normal mt-1">收款账户：{status.account.name} · {status.account.email}{status.account.id ? ` · ID ${status.account.id}` : ""}{status.account.site ? ` · ${status.account.site}` : ""}</div>}
          <div className="font-normal mt-1">已开启方式：{[status.pix && "Pix", status.card && "信用卡分期", status.boleto && "Boleto"].filter(Boolean).join(" / ") || "无"}</div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-center text-sm">
          {[["1️⃣ 选渠道", "Mercado Pago\nPix/分期/boleto"], ["2️⃣ 填密钥", "下方粘贴测试/正式\nAccess Token"], ["3️⃣ 测试连接", "点「测试连接」\n验证收款账户"], ["4️⃣ 启用收款", "打开启用开关\n切正式模式"]].map(([t, d]) => (
            <div key={t} className="bg-cream rounded-2xl p-3"><div className="font-black">{t}</div>
              <div className="text-xs text-gray-600 whitespace-pre-line mt-1">{d}</div></div>))}
        </div>
        <ol className="text-sm text-gray-600 space-y-1 list-decimal pl-5">
          <li>用公司 CNPJ（或 CPF）在 <a className="text-blue-700 underline" href="https://www.mercadopago.com.br" target="_blank" rel="noreferrer">mercadopago.com.br</a> 注册商家账号并完成身份验证；</li>
          <li>进入开发者后台 <a className="text-blue-700 underline" href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noreferrer">Suas integrações → Criar aplicação</a>，选「Pagamentos online / Checkout API」；</li>
          <li>在应用「Credenciais」里先复制<strong>测试</strong> Access Token / Public Key 填到下方，模式选「测试」，下单验证 Pix 二维码；</li>
          <li>在应用「Webhooks」里填下方回调地址并勾选 payment 事件，把生成的 Webhook Secret 填到下方；</li>
          <li>测试通过后复制<strong>正式</strong>密钥，模式切换为「正式」即可真实收款（Pix/分期/boleto）。</li>
        </ol>
        <div className="flex flex-wrap gap-2 items-center text-sm bg-cream rounded-xl px-3 py-2">
          <span className="flex-1 break-all">Webhook 回调地址：<b>{webhook}</b></span>
          <CopyBtn text={webhook} label="一键复制" />
        </div>
        <div className="text-sm">{status.configured
          ? <span className="text-green-700 font-bold">✅ 已配置密钥（{status.mode === "live" ? "正式模式" : "测试模式"}）</span>
          : <span className="text-amber-700 font-bold">⚠️ 未配置密钥：当前演示模式，不真实收款</span>}</div>
        <div className="flex gap-2 flex-wrap">
          {[["test", "测试模式"], ["live", "正式模式"]].map(([v, l]) => (
            <button key={v} onClick={() => set("mpMode", v)}
              className={`px-4 py-2 rounded-full border text-sm ${f.mpMode === v ? "bg-brand text-white font-bold" : ""}`}>{l}</button>))}
          {toggle("mpEnabled", "✅ 启用收款")}{toggle("mpPixEnabled", "Pix")}{toggle("mpCardEnabled", "信用卡分期")}{toggle("mpBoletoEnabled", "Boleto")}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Secret label="测试 Access Token" set={status.hasTestToken} value={f.mpAccessTokenTest || ""} onChange={(v: string) => set("mpAccessTokenTest", v)} />
          <Secret label="测试 Public Key" set={status.hasTestPublic} value={f.mpPublicKeyTest || ""} onChange={(v: string) => set("mpPublicKeyTest", v)} />
          <Secret label="正式 Access Token" set={status.hasLiveToken} value={f.mpAccessTokenLive || ""} onChange={(v: string) => set("mpAccessTokenLive", v)} />
          <Secret label="正式 Public Key" set={status.hasLivePublic} value={f.mpPublicKeyLive || ""} onChange={(v: string) => set("mpPublicKeyLive", v)} />
          <Secret label="Webhook Secret（回调签名校验）" set={status.hasWebhookSecret} value={f.mpWebhookSecret || ""} onChange={(v: string) => set("mpWebhookSecret", v)} />
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className="bg-brand text-white font-bold px-6 py-3 rounded-full" onClick={() => save("payment.save")}>保存收款配置</button>
          <button className="border-2 border-brand text-brand font-bold px-6 py-3 rounded-full" onClick={async () => {
            await save("payment.save");
            const d = await callApi("/api/admin", { action: "payment.test" });
            if (d.message) alert(d.message);
            router.refresh();
          }}>🔌 测试连接</button>
        </div>
        <p className="text-xs text-gray-400">密钥只写不回显；也可改填服务器 .env（MERCADO_PAGO_ACCESS_TOKEN 等，见 .env.example），后台填写优先。</p>
      </section>
      <section className="border rounded-2xl p-4 bg-white space-y-3">
        <div className="font-bold">🚚 Correios 物流 API 对接（实时轨迹）</div>
        <ol className="text-sm text-gray-600 space-y-1 list-decimal pl-5">
          <li>与 Correios 签企业合同（contrato comercial），在 <a className="text-blue-700 underline" href="https://cws.correios.com.br" target="_blank" rel="noreferrer">Correios Web Services (CWS)</a> 开通 API 并生成访问密码；</li>
          <li>把账号（usuário）、API 密码、合同号、cartão de postagem 填到下方并开启；</li>
          <li>发货后订单页点「同步 Correios 轨迹」即拉真实轨迹，消费者订单查询页实时显示。未配置时为手动轨迹+演示轨迹（明确标注）。</li>
        </ol>
        <div className="text-sm">{status.correiosConfigured
          ? <span className="text-green-700 font-bold">✅ Correios API 已配置</span>
          : <span className="text-amber-700 font-bold">⚠️ Correios API 未配置：手动/演示轨迹模式</span>}</div>
        <div className="flex gap-2">{toggle("correiosEnabled", "开启 Correios API 同步")}</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-sm">Correios 账号（usuário）<input className={input} value={f.correiosUser || ""} placeholder={status.correiosUserSet ? "已配置（留空不改）" : ""} onChange={e => set("correiosUser", e.target.value)} /></label>
          <Secret label="Correios API 密码" set={status.correiosPasswordSet} value={f.correiosPassword || ""} onChange={(v: string) => set("correiosPassword", v)} />
          <label className="text-sm">合同号（contrato）<input className={input} value={f.correiosContract || ""} placeholder={status.correiosContractSet ? "已配置（留空不改）" : ""} onChange={e => set("correiosContract", e.target.value)} /></label>
          <label className="text-sm">Cartão de postagem<input className={input} value={f.correiosCard || ""} placeholder={status.correiosCardSet ? "已配置（留空不改）" : ""} onChange={e => set("correiosCard", e.target.value)} /></label>
        </div>
        <button className="bg-brand text-white font-bold px-6 py-3 rounded-full" onClick={() => save("logistics.save")}>保存物流配置</button>
        <p className="text-xs text-gray-400">也可填 .env 预留项 CORREIOS_USER / CORREIOS_PASSWORD / CORREIOS_CONTRACT / CORREIOS_CARD / CORREIOS_ENABLED=1。</p>
      </section>

      <section className="border rounded-2xl p-4 bg-white space-y-4">
        <div className="font-bold">🚛 其他物流商（Loggi / Jadlog / Total Express / Azul Cargo / Kangu）</div>
        <p className="text-sm text-gray-600">发货时选物流商、填运单号，订单页自动生成官网追踪链接（模板里 {"{code}"} 会替换成运单号，可改成你账号的专属链接）。
          没填账号/API 时为<b>手动单号 + 追踪链接模式</b>（已标注）；填了账号/API 先保存备用，轨迹自动同步需该物流商开通 API 后再对接。</p>
        {(status.carriers || []).map((c: any) => (
          <div key={c.id} className="border rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <b>{c.nameZh}</b>
              {(c.accountSet || c.apiKeySet)
                ? <span className="text-xs bg-green-100 text-green-800 rounded-full px-2 py-0.5">账号/API 已保存</span>
                : <span className="text-xs bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">手动单号+追踪链接模式</span>}
              {toggle(`carrier_${c.id}_enabled`, "启用")}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-sm">账号 / 合同号<input className={input} value={f[`carrier_${c.id}_account`] || ""}
                placeholder={c.accountSet ? "已配置（留空不改，填 CLEAR 清除）" : "未配置"} onChange={e => set(`carrier_${c.id}_account`, e.target.value)} /></label>
              <Secret label="API 密钥 / Token" set={c.apiKeySet} value={f[`carrier_${c.id}_apiKey`] || ""}
                onChange={(v: string) => set(`carrier_${c.id}_apiKey`, v)} />
            </div>
            <label className="text-sm block">追踪链接模板（{"{code}"} = 运单号）
              <input className={input} value={f[`carrier_${c.id}_template`] || ""} placeholder={c.template || "https://…/{code}"}
                onChange={e => set(`carrier_${c.id}_template`, e.target.value)} /></label>
          </div>))}
        <button className="bg-brand text-white font-bold px-6 py-3 rounded-full" onClick={() => save("logistics.save")}>保存物流商配置</button>
      </section>
      {msg && <p className="text-green-700 text-sm">{msg}</p>}
    </div>
  );
}

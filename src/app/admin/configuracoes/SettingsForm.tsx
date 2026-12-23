"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, ImageInput } from "@/components/AdminUI";
import { THEMES, normalizeTheme } from "@/lib/theme";
const GROUPS: [string, [string, string][]][] = [
  ["店铺信息", [["storeName", "店名"], ["logoUrl", "Logo URL"], ["primaryColor", "主色（如 #0f3d2e）"], ["footerText", "页脚文案"], ["announcementPt", "公告栏（葡语）"], ["announcementZh", "公告栏（中文）"]]],
  ["支付优惠", [["pixDiscountPercent", "Pix折扣百分比（默认10，填0关闭；填5=Pix减5%）"]]],
  ["首页海报（留空用默认文案/图片）", [["heroEyebrowPt", "海报小字（葡语）LOJA OFICIAL / BRASIL"], ["heroEyebrowZh", "海报小字（中文）"],
    ["heroTitlePt", "海报大标题（葡语）O melhor do seu dia."], ["heroTitleZh", "海报大标题（中文）"],
    ["heroSubPt", "海报副标题（葡语）"], ["heroSubZh", "海报副标题（中文）"],
    ["heroBtnPt", "海报按钮（葡语）Explorar coleção"], ["heroBtnZh", "海报按钮（中文）"],
    ["heroImageUrl", "海报图片URL（默认 /images/hero-poster.jpg）"]]],
  ["企业与页脚公司信息（未填显示占位）", [["companyName", "公司名称"], ["cnpj", "CNPJ"], ["address", "营业地址"],
    ["serviceHours", "营业时间（如 Seg-Sex 9h-18h）"], ["supportEmail", "客服邮箱"], ["whatsapp", "WhatsApp（如 5511999999999）"],
    ["certName", "认证名称（与核验链接成对填才显示）"], ["certUrl", "认证核验链接 https://..."]]],
  ["营销与像素", [["googleAnalyticsId", "Google Analytics / GTM ID (G-... 或 GTM-...)"], ["googleAdsId", "Google Ads 转化 ID (AW-...)"], ["metaPixelId", "Meta Pixel ID"], ["tiktokPixelId", "TikTok Pixel ID"],
    ["whatsappToken", "WhatsApp Business Token"], ["whatsappPhoneNumberId", "WhatsApp Phone Number ID（号码ID）"],
    ["whatsappVerifyToken", "WhatsApp Webhook 验证口令（自设一串，与 Meta 回调页填一致，不回显）"],
    ["whatsappAppSecret", "WhatsApp App Secret（可选，填了校验回调签名，不回显）"],
    ["metaAppId", "Meta App ID（应用编号，开发者后台-应用设置-基本）"], ["metaAppSecret", "Meta App Secret（应用密钥，不回显）"],
    ["metaSystemUserToken", "Meta 系统用户令牌（授权回调自动保存，不回显）"],
    ["instagramAccountId", "Instagram 商业账号 ID（授权回调自动填）"], ["facebookPageToken", "Facebook 主页 Token（授权回调自动填）"], ["tiktokToken", "TikTok Access Token"],
    ["instagramUrl", "Instagram 主页链接（产品页分享直达，如 https://www.instagram.com/peiruman）"],
    ["tiktokUrl", "TikTok 主页链接（产品页分享直达，如 https://www.tiktok.com/@peiruman）"],
    ["facebookUrl", "Facebook 主页链接（页脚社交入口）"]]],
  ["AI视频生成（代理素材工作室）", [["aiVideoEndpoint", "AI视频 API Endpoint"], ["aiVideoApiKey", "AI视频 API Key"]]],
  ["上线运营", [["maintenanceMode", "维护模式（1=开启维护页，0=关闭）"], ["paymentTimeoutMinutes", "支付超时释放库存（分钟，默认30）"],
    ["pauseOrders", "暂停下单（1=暂停，0=正常）"], ["pauseRegister", "暂停注册（1=暂停，0=正常）"],
    ["forceEmailVerification", "下单强制验证邮箱（默认关=只提醒不拦截，1=未验证不许下单）"],
    ["maintenanceNoticePt", "维护公告（葡语）"], ["maintenanceNoticeZh", "维护公告（中文）"],
    ["commissionWaitDays", "佣金等待期：签收后天数（默认7）"], ["withdrawMin", "提现最低额 BRL（默认10）"],
    ["withdrawDailyLimit", "提现24小时上限 BRL（默认5000）"], ["maxDiscountRate", "总折扣上限占比（默认0.6）"],
    ["agreementVersion", "代理协议版本（如 2026-12-18）"]]],
  ["代理付费版（工具月费，默认关闭=全部代理全功能）", [["agentPaidPlanEnabled", "开启付费版区分（1=开，0=关/默认）"],
    ["agentPaidPlanPrice", "付费版月费 BRL（默认49）"], ["agentPaidCommissionBonus", "付费版佣金加成（0.02=+2个百分点）"],
    ["agentFreeAiQuota", "免费版AI次数/月（默认5）"], ["agentPaidAiQuota", "付费版AI次数/月（默认100）"],
    ["agentPaidWithdrawWaitDays", "付费版佣金等待天数/快提现（默认2，免费版用上方等待期）"]]],
  ["人脸认证服务商（未配置走人工审核，禁止自动通过）", [["faceProvider", "服务商 idwall/unico/serpro"], ["faceEndpoint", "服务商 API Endpoint"], ["faceApiKey", "服务商 API Key（建议填 .env FACE_API_KEY）"], ["faceThreshold", "比对通过分数（默认80）"]]],
  ["NF-e 开票（Focus NFe 正式开票，A1证书上传 Focus 平台）", [["focusNfeToken", "Focus NFe Token de Produção（生产 Token，不回显）"],
    ["focusNfeTokenHomologation", "Focus NFe Token de Homologação（测试 Token，不回显）"],
    ["nfeCnpj", "开票 CNPJ"], ["nfeIe", "IE 州注册号"], ["nfeEnv", "环境 homologation测试/production生产（Token 须与环境一致）"],
    ["nfeAutoIssue", "付款后自动开票（默认关，1=开/0=关；退款自动取消发票，超24h走退货发票）"], ["nfeCsosn", "ICMS CSOSN（Simples Nacional 默认102，会计确认）"],
    ["nfeCfopInState", "CFOP 州内（默认5102）"], ["nfeCfopOutState", "CFOP 跨州（默认6102）"]]],
  ["通知模板（{code}{total}{tracking}{name}）", [["tplOrderCreated", "下单通知（邮件/WhatsApp）"], ["tplOrderShipped", "发货通知"], ["tplOrderDelivered", "送达通知"], ["tplReturnUpdate", "退货通知"]]],
  ["邮件 SMTP / CDN / 税务（未配置走演示发件箱）", [["smtpHost", "SMTP 服务器（如 smtp.resend.com）"], ["smtpPort", "SMTP 端口（默认587；465需SSL填1）"],
    ["smtpUser", "SMTP 账号"], ["smtpPassword", "SMTP 密码（不回显）"], ["smtpFrom", "发件邮箱"], ["smtpSecure", "SSL（465填1）"],
    ["cdnBaseUrl", "CDN 域名（可选，如 https://cdn.peiruman.com.br）"], ["cronSecret", "自动化 Cron 密钥（与服务器 crontab 一致，不回显）"], ["taxRegime", "税制（如 Simples Nacional Anexo I）"],
    ["taxRatePercent", "预估税率%（默认6）"], ["siteUrl", "站点URL（如 https://www.peiruman.com.br）"]]],
  ["物流与发票", [["freightFreeThreshold", "免邮门槛 BRL（默认99，填0关闭；全站文案与结账统一）"], ["warehouseCity", "仓库城市"], ["invoiceIssuer", "NF-e 开票主体/ERP说明"]]],
];
// 密钥类字段走 secrets.save 专用接口（仅超级管理员）；普通设置走 settings.save
const SECRET_KEYS = new Set(["whatsappToken", "whatsappVerifyToken", "whatsappAppSecret", "metaAppSecret",
  "metaSystemUserToken", "facebookPageToken", "tiktokToken", "aiVideoApiKey", "aiImageApiKey", "cronSecret",
  "faceApiKey", "focusNfeToken", "focusNfeTokenHomologation", "smtpPassword"]);
export default function SettingsForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  // Pix 折扣未保存过时显示默认值10（与前台/结算读取口径一致）；明确填0才关闭
  const [f, setF] = useState<any>({ ...initial,
    pixDiscountPercent: initial.pixDiscountPercent === undefined || initial.pixDiscountPercent === "" ? "10" : initial.pixDiscountPercent });
  const [msg, setMsg] = useState("");
  const [testTo, setTestTo] = useState("");
  const [testMsg, setTestMsg] = useState("");
  const [testing, setTesting] = useState(false);
  const [diag, setDiag] = useState<any>(null); const [diagnosing, setDiagnosing] = useState(false);
  const [savedSecrets, setSavedSecrets] = useState<Set<string>>(new Set());
  return (
    <form className="space-y-5" onSubmit={async e => {
      e.preventDefault(); setMsg("");
      const normal: Record<string, string> = {}; const secrets: Record<string, string> = {};
      for (const [k, v] of Object.entries(f)) {
        if (SECRET_KEYS.has(k)) { if (v && v !== "__SET__") secrets[k] = String(v); }
        else normal[k] = String(v ?? "");
      }
      const d = await callApi("/api/admin", { action: "settings.save", data: normal });
      if (!d.ok) { setMsg(d.error || "保存失败"); return; }
      if (Object.keys(secrets).length) {
        const sd = await callApi("/api/admin", { action: "secrets.save", data: secrets });
        if (!sd.ok) { setMsg("普通设置已保存 ✓；密钥未保存：" + (sd.error || "只有超级管理员能保存密钥类设置")); router.refresh(); return; }
        setSavedSecrets(prev => new Set([...prev, ...Object.keys(secrets)]));
        setF((prev: any) => { const n = { ...prev }; for (const k of Object.keys(secrets)) n[k] = "__SET__"; return n; });
      }
      setMsg("已保存 ✓"); router.refresh();
    }}>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-1">全站主题配色</div>
        <p className="text-sm text-gray-500 mb-3">十二套随意切换（原三套+9套知名独立站风格）：前台商城、商家后台、代理后台同步生效。点选立即预览，点下方「保存设置」后全站持久生效。默认：藏青 + 金 + 白。</p>
        <div className="grid sm:grid-cols-3 gap-3">
          {THEMES.map(th => {
            const active = normalizeTheme(f.theme) === th.id;
            return (
              <button type="button" key={th.id} aria-pressed={active}
                onClick={() => { setF({ ...f, theme: th.id }); document.documentElement.dataset.theme = th.id; }}
                className={`text-left border-2 rounded-2xl p-3 transition ${active ? "border-brand shadow-md" : "border-gray-200 hover:border-gray-300"}`}>
                <span className="flex gap-1.5 mb-2">{th.swatches.map(c =>
                  <span key={c} className="w-8 h-8 rounded-lg border border-black/10" style={{ background: c }} />)}</span>
                <span className="block font-bold text-sm">{th.nameZh}{active ? " ✓ 当前" : ""}</span>
                <span className="block text-xs text-gray-500 mt-0.5">{th.descZh}</span>
              </button>);
          })}
        </div>
      </section>
      {GROUPS.map(([title, fields]) => (
        <section key={title} className="border rounded-2xl p-4 bg-white">
          <div className="font-bold mb-3">{title}</div>
          <div className="grid sm:grid-cols-2 gap-3">
            {fields.map(([key, label]) => key === "heroImageUrl" ? (
              <div key={key} className="sm:col-span-2">
                <ImageInput label={label} hint="推荐尺寸 1920×1080（16:9 横图），留空用默认海报图" value={f[key] || ""} onChange={(v: string) => setF({ ...f, [key]: v })} />
              </div>
            ) : (
              <label key={key} className="text-sm">{label}
                <input className="w-full border rounded-xl px-3 py-2 mt-1"
                  value={SECRET_KEYS.has(key) && f[key] === "__SET__" ? "" : f[key] || ""}
                  onChange={e => setF({ ...f, [key]: e.target.value })}
                  placeholder={key === "pixDiscountPercent" ? "10"
                    : SECRET_KEYS.has(key) && (initial[key] === "__SET__" || savedSecrets.has(key)) ? "已设置，留空不修改（仅超管可改）" : "留空可填"}
                  {...(key === "pixDiscountPercent" ? { type: "number", min: 0, max: 100, step: "0.1", inputMode: "decimal" as const }
                    : SECRET_KEYS.has(key) ? { type: "password", autoComplete: "new-password" } : {})} />
              </label>))}
          </div>
        </section>))}
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-1">💬 WhatsApp Webhook 回调</div>
        <p className="text-sm text-gray-500">Meta 开发者后台 WhatsApp「生产设置-配置 Webhook」里填：回调网址 <b className="break-all">https://peiruman.com.br/api/whatsapp/webhook</b>，验证口令填上面「营销与像素」里自设的那串（先保存设置再去 Meta 点验证）。客户发来的消息和发送状态会记录到后台通知中心。</p>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-1">📸 Meta 社交授权回调（Instagram / Facebook）</div>
        <p className="text-sm text-gray-500">Meta 开发者后台「定制 Instagram 用例 → 配置你的应用 → 注册新的跳转网址」填：<b className="break-all">https://peiruman.com.br/api/auth/callback</b>。先在上方「营销与像素」填 Meta App ID / App Secret 并保存，再打开 Meta 生成的登录网址授权（用已登录商家后台的浏览器），授权后会跳回本站确认页（防他人诱导覆盖令牌），点「确认保存授权」后系统用户令牌、Facebook 主页 Token、Instagram 商业账号 ID 才会保存到上方字段。</p>
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-1">📧 邮件诊断 / 发送测试邮件</div>
        <p className="text-sm text-gray-500 mb-3">先点下方「保存设置」保存 SMTP，再发测试。Resend：服务器 smtp.resend.com、端口 587、账号 resend、密码 API Key、发件 no-reply@peiruman.com.br。失败会显示服务商原始错误。</p>
        <div className="flex flex-wrap gap-2">
          <input className="border rounded-xl px-3 py-2 flex-1 min-w-[220px]" placeholder="收件邮箱（留空发到管理员邮箱）" value={testTo} onChange={e => setTestTo(e.target.value)} />
          <button type="button" disabled={testing} className="bg-black text-white font-bold px-5 py-2 rounded-full disabled:opacity-50"
            onClick={async () => { setTesting(true); setTestMsg("");
              const d = await callApi("/api/admin", { action: "mail.test", to: testTo.trim() });
              setTesting(false); setTestMsg(d.ok ? (d.message || "已发送 ✓") : (d.error || "发送失败")); }}>
            {testing ? "发送中…" : "发送测试邮件"}</button>
        </div>
        {testMsg && <p className="text-sm mt-2 break-all">{testMsg}</p>}
        <div className="mt-4 border-t pt-3">
          <button type="button" disabled={diagnosing} className="border-2 border-black font-bold px-5 py-2 rounded-full disabled:opacity-50"
            onClick={async () => { setDiagnosing(true); const d = await callApi("/api/admin", { action: "mail.diagnose" }); setDiagnosing(false); setDiag(d.ok ? d : { error: d.error || "诊断失败" }); }}>
            {diagnosing ? "诊断中…" : "一键邮件诊断"}</button>
          {diag?.error && <p className="text-sm mt-2 text-red-600">{diag.error}</p>}
          {diag?.checks && <div className="mt-3 space-y-2 text-sm">
            <p className="font-bold">{diag.complete ? "✅ SMTP 配置完整" : "⚠️ SMTP 配置不完整，先修下面红项"} · 近24小时验证邮件：{Object.entries(diag.verify24h || {}).map(([k, v]: any) => `${k} ${v}`).join(" / ") || "无记录（注册没触发发送）"}</p>
            {diag.checks.map((c: any) => <p key={c.label}><span className={c.ok ? "text-green-700 font-bold" : "text-red-600 font-bold"}>{c.ok ? "✅" : "❌"} {c.label}</span>：{c.detail}</p>)}
            <p className="font-bold pt-2">最近发送记录（测试成功但注册不到，看 verify_email 是否 sent、收件人对不对）</p>
            {(diag.recent || []).length === 0 && <p className="text-gray-500">暂无发送记录</p>}
            {(diag.recent || []).map((r: any, i: number) => <p key={i} className="border rounded-xl px-3 py-2 break-all">
              <b className={r.status === "sent" ? "text-green-700" : "text-red-600"}>{r.status}</b> · {r.purpose} · {r.toEmail} · {new Date(r.createdAt).toLocaleString("zh-CN")}<br />{r.subject}
              {r.error && <><br /><span className="text-red-600">{r.errorZh}</span><br /><span className="text-gray-500">原始错误：{r.error}</span></>}</p>)}
          </div>}
        </div>
      </section>
      <div className="flex items-center gap-3">
        <button className="bg-brand text-white font-bold px-6 py-3 rounded-full">保存设置</button>
        {msg && <span className="text-green-700 text-sm">{msg}</span>}
      </div>
    </form>
  );
}

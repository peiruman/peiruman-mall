import { getSettings } from "@/lib/db";
import { paymentConfig } from "@/lib/payment";
import { correiosConfigured, CARRIERS } from "@/lib/logistics";
import PaymentForm from "./PaymentForm";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminPayments() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const [s, cfg, correios] = await Promise.all([getSettings(), paymentConfig(), correiosConfigured()]);
  // 只传配置状态，密钥明文绝不下发前端
  const status = { mode: cfg.mode, pix: cfg.pix, card: cfg.card, boleto: cfg.boleto, configured: cfg.configured,
    hasTestToken: !!(s.mpAccessTokenTest || process.env.MERCADO_PAGO_ACCESS_TOKEN), hasTestPublic: !!s.mpPublicKeyTest,
    hasLiveToken: !!s.mpAccessTokenLive, hasLivePublic: !!s.mpPublicKeyLive,
    hasWebhookSecret: !!(s.mpWebhookSecret || process.env.MERCADO_PAGO_WEBHOOK_SECRET),
    correiosEnabled: (s.correiosEnabled || process.env.CORREIOS_ENABLED) === "1", correiosConfigured: correios,
    correiosUserSet: !!(s.correiosUser || process.env.CORREIOS_USER),
    correiosPasswordSet: !!(s.correiosPassword || process.env.CORREIOS_PASSWORD),
    correiosContractSet: !!(s.correiosContract || process.env.CORREIOS_CONTRACT),
    correiosCardSet: !!(s.correiosCard || process.env.CORREIOS_CARD),
    carriers: CARRIERS.filter(c => c.id !== "correios").map(c => ({ id: c.id, nameZh: c.nameZh, namePt: c.namePt,
      template: c.template, enabled: s[`carrier_${c.id}_enabled`] === "1",
      accountSet: !!s[`carrier_${c.id}_account`], apiKeySet: !!s[`carrier_${c.id}_apiKey`],
      customTemplate: s[`carrier_${c.id}_template`] || "" })),
    enabled: cfg.enabled, hasToken: cfg.hasToken,
    account: { id: s.mpAccountId || "", name: s.mpAccountName || "", email: s.mpAccountEmail || "", site: s.mpAccountSite || "" } };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">💳 支付与收款（绑定收款方式）</h1>
      <p className="text-sm text-gray-500">在这里绑定你的收款方式：选渠道 → 填密钥 → 测试连接 → 启用。下方还有物流对接（Correios / Loggi / Jadlog / Total Express / Azul Cargo / Kangu）。</p>
      <p className="text-sm text-gray-500">收款核对：<a className="text-brand font-bold" href="/admin/relatorios#conciliacao">收款对账（MP ↔ 本地订单，差异标记/批量核对）</a> · <a className="text-brand font-bold" href="/admin/financeiro">佣金结算与 Pix 提现</a></p>
      <PaymentForm status={status} />
    </div>
  );
}

import { db, getSettings, stripSecretSettings } from "@/lib/db";
import { ensureFreightTemplates } from "@/lib/freight";
import { mailConfig } from "@/lib/mail";
import { faceConfig } from "@/lib/face";
import { nfeConfig } from "@/lib/invoice";
import { getCurrentUser } from "@/lib/auth";
import SettingsForm from "./SettingsForm";
import DemoCleanup from "./DemoCleanup";
import AdminAccount from "./AdminAccount";
import { requirePermission } from "@/lib/adminGuard";
import { getBackupStatus, backupStatusText } from "@/lib/backupStatus";
export const dynamic = "force-dynamic";

// 示例产品 slug（seed 种子，上线前下架或改真实价格库存）
const DEMO_PRODUCT_SLUGS = ["meia-poa-renda", "meia-listrada-punho", "meia-jacquard-retro", "meia-laco-bordado",
  "meia-basica-unissex", "vestido-floral", "blusa-basica", "kit-skincare", "batom-matte", "organizador-cozinha",
  "fone-bluetooth", "bolsa-transversal", "garrafa-termica-outdoor", "mochila-trilha", "lanterna-camping"];

export default async function AdminSettings() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const [me, settings, freight, mail, face, nfe, demoOrders, demoAgents, demoProducts, demoClicks, demoCustomers] =
    await Promise.all([
      getCurrentUser(),
      getSettings(), ensureFreightTemplates(), mailConfig(), faceConfig(), nfeConfig(),
      db.order.count({ where: { code: { startsWith: "DEMO-" } } }),
      db.agentProfile.count({ where: { slug: { in: ["demo", "demo-sub"] }, status: "approved" } }),
      db.product.count({ where: { slug: { in: DEMO_PRODUCT_SLUGS }, active: true } }),
      db.linkClick.count({ where: { agentSlug: { in: ["demo", "demo-sub"] } } }),
      db.agentCustomer.count({ where: { email: { endsWith: "@exemplo.com" } } }),
    ]);
  const smtpOk = !!(mail.host && mail.user);
  const cdn = settings.cdnBaseUrl || process.env.CDN_BASE_URL || "";
  const cronOk = !!(settings.cronSecret || process.env.CRON_SECRET);
  const backup = getBackupStatus(); // 只读探查 backups/ 最近备份时间（不执行命令）
  // [名称, 已配?, 说明/待填项]
  const checklist: [string, boolean, string][] = [
    ["运费模板", freight.length > 0,
      `已预设 ${freight.length} 个模板（PAC 满99包邮 / SEDEX 满199 / Jadlog / Loggi 满79 / 包邮 / 自提），在「运费模板」按真实成本改价`],
    ["邮件 SMTP", smtpOk,
      smtpOk ? `已配置 ${mail.host}:${mail.port}，发件 ${mail.from}` :
        "待填：下方 SMTP 服务器/账号/密码（推荐 Resend/SES/Zoho，端口587或465+SSL填1）；未填时邮件进演示发件箱（风控页可查），不真发"],
    ["NF-e 发票", nfe.configured,
      nfe.configured
        ? `Focus NFe 正式开票已配置（环境 ${nfe.env === "production" ? "生产" : "测试"}，CNPJ 已填${nfe.ie ? "，IE 已填" : ""}，A1证书在 Focus 平台）；订单页/财务页点开票即经 SEFAZ 授权`
        : `演示开票模式（无税务效力）${nfe.cnpj ? "，CNPJ 已填" : "，CNPJ 待填"}；待填：下方「NF-e 开票」Focus NFe Token（与环境一致）+ 开票 CNPJ，A1证书上传 Focus 平台后即正式开票`],
    ["人脸认证", face.configured,
      face.configured ? `已配置服务商 ${face.provider}，阈值 ${face.threshold}` :
        "待填：服务商（Idwall/Unico/Serpro）Endpoint + API Key；未填走人工审核（后台对照证件照），禁止自动通过，代理照常可审核开通"],
    ["CDN", !!cdn,
      cdn ? `已配置 ${cdn}，新上传图片 URL 自动走 CDN` :
        "可选待填：CDN 域名（如 https://cdn.peiruman.com.br，需先在 Cloudflare/云厂商绑定回源）；未填图片走本站 /uploads，功能不受影响"],
    ["数据备份", backup.configured && !backup.stale,
      `${backupStatusText(backup)} 服务器 cron 每日跑 npm run backup（SQLite快照+uploads+SHA256，保留30天）；手动备份在服务器项目目录执行 npm run backup（网页不执行命令），crontab 命令见下方，异常汇总见 /admin/alertas`],
    ["自动化 cron", cronOk,
      cronOk ? "CRON_SECRET 已配置，服务器定时调用自动化/释放超时订单" :
        "待填：服务器 .env 设 CRON_SECRET（随机长串）并加 crontab 定时调用，命令见下方；未配时自动化靠后台手动运行"],
    ["演示数据", demoOrders + demoAgents + demoProducts === 0,
      demoOrders + demoAgents + demoProducts === 0 ? "已清理干净" :
        `待清理：演示订单 ${demoOrders} / 演示代理 ${demoAgents} / 在架示例产品 ${demoProducts}，用下方清理入口（先备份）`],
  ];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">系统设置</h1>
      <p className="text-sm text-gray-500">公司信息、支付、营销渠道密钥先留空，上线时补充。支付密钥建议填在服务器 .env（更安全），此处填写的像素/GA ID 会全站注入。</p>

      {me && <AdminAccount email={me.email} name={me.name} />}

      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-bold mb-3">🚀 上线配置清单（已配 / 待填）</div>
        <div className="space-y-2">
          {checklist.map(([name, ok, note]) => (
            <div key={name} className="flex flex-wrap gap-2 items-start border-b last:border-0 pb-2 text-sm">
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${ok ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>
                {ok ? "✅ 已配" : "⏳ 待填"}</span>
              <b className="shrink-0">{name}</b>
              <span className="text-gray-600 flex-1 min-w-[220px]">{note}</span>
            </div>))}
        </div>
        <div className="mt-4 bg-neutral-900 text-neutral-100 rounded-xl p-3 text-xs overflow-x-auto whitespace-pre">{`# VPS 上一次性加定时任务（crontab -e 粘贴，CRON_SECRET 与服务器 .env 一致）
# 每日 03:30 备份（保留30天，建议再同步异地）
30 3 * * * cd /var/www/peiruman-mall && /usr/bin/npm run backup >> /var/log/peiruman-backup.log 2>&1
# 每小时：自动化规则（低库存/高额订单/超时未付提醒）
0 * * * * curl -s -X POST -H "x-cron-secret: $CRON_SECRET" https://peiruman.com.br/api/automation/run >/dev/null
# 每10分钟：释放支付超时预留库存
*/10 * * * * curl -s -X POST -H "x-cron-secret: $CRON_SECRET" https://peiruman.com.br/api/orders/release-expired >/dev/null`}</div>
        <p className="text-xs text-gray-500 mt-2">注：crontab 里 $CRON_SECRET 需替换成 .env 里的实际值或在 crontab 顶部定义。备份恢复演练：npm run backup 后 npm run backup:drill。</p>
      </section>

      <DemoCleanup counts={{ demoOrders, demoAgents, demoProducts, demoClicks, demoCustomers }} />
      <SettingsForm initial={stripSecretSettings(settings)} />
    </div>
  );
}

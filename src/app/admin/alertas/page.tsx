import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { getBackupStatus, backupStatusText } from "@/lib/backupStatus";
export const dynamic = "force-dynamic";

// 异常预警汇总：支付失败/待支付超时、低库存、提现待审、退款退货待审、代理待审核、系统健康。
// 按权限过滤：无对应权限的类别不查询、不显示数量（防子账号越权窥探财务/订单等数据）；
// 所有管理员可见本页框架与通知中心入口。只读汇总，处理去各业务页。
type Card = { title: string; count: number | string; desc: string; href: string; alert?: boolean };

export default async function AdminAlerts() {
  const user = await getCurrentUser();
  if (!user) redirect("/conta");
  if (user.role !== "admin") redirect("/");
  const can = (perm: string) => hasPermission(user, perm);
  const now = new Date();
  const cards: Card[] = [];

  if (can("orders")) {
    const [failed, overdue, lateRefund] = await Promise.all([
      db.order.count({ where: { paymentStatus: "failed", status: { notIn: ["cancelled", "refunded"] } } }),
      // 待支付超时：预留时限已过仍未付，或无时限且下单超2小时未付
      db.order.count({ where: { paymentStatus: "pending", status: "created", OR: [
        { reservedUntil: { lt: now } },
        { reservedUntil: null, createdAt: { lt: new Date(now.getTime() - 2 * 36e5) } } ] } }),
      db.order.count({ where: { latePaymentStatus: "refund_pending" } }),
    ]);
    cards.push(
      { title: "💳 支付失败订单", count: failed, alert: failed > 0, href: "/admin/pedidos",
        desc: "paymentStatus=failed 且未取消/未退款；去订单页核对支付状态、联系顾客重新支付" },
      { title: "⏰ 待支付超时", count: overdue, alert: overdue > 0, href: "/admin/pedidos",
        desc: "已过预留时限（或下单超2小时）仍未付款；确认库存是否已释放、是否需催付或取消" },
      { title: "↩️ 迟到付款待人工退款", count: lateRefund, alert: lateRefund > 0, href: "/admin/pedidos",
        desc: "超时释放后才到账的付款，不恢复订单，需人工原路退款后标记" },
    );
  }
  if (can("products")) {
    const vars = await db.productVariant.findMany({ where: { active: true }, select: { stock: true, lowStockAt: true } });
    const low = vars.filter(v => v.stock > 0 && v.stock <= v.lowStockAt).length;
    const out = vars.filter(v => v.stock <= 0).length;
    cards.push(
      { title: "⚠️ 低库存 SKU", count: low, alert: low > 0, href: "/admin/estoque?filter=low",
        desc: "在售 SKU 库存 ≤ 各自预警线（且未缺货）；去库存页补货或调预警线" },
      { title: "🚫 缺货 SKU", count: out, alert: out > 0, href: "/admin/estoque?filter=out",
        desc: "在售 SKU 库存为 0；补货或下架对应规格，避免顾客下单失败" },
    );
  }
  if (can("finance")) {
    const [agentW, customerW, approvedW] = await Promise.all([
      db.withdrawal.count({ where: { status: "pending" } }),
      db.customerWithdrawal.count({ where: { status: "pending" } }),
      db.withdrawal.count({ where: { status: "approved" } }),
    ]);
    cards.push(
      { title: "💰 提现待审核", count: agentW + customerW, alert: agentW + customerW > 0, href: "/admin/financeiro",
        desc: `代理提现 ${agentW} 笔 + 买家钱包提现 ${customerW} 笔待审；核对 Pix 键与金额后批准/驳回` },
      { title: "🏦 提现已批准待打款", count: approvedW, alert: approvedW > 0, href: "/admin/financeiro",
        desc: "代理提现已批准但未标记打款；打款后在财务页确认，避免重复付款" },
    );
  }
  if (can("support")) {
    const [requested, received] = await Promise.all([
      db.returnRequest.count({ where: { status: "requested" } }),
      db.returnRequest.count({ where: { status: "received" } }),
    ]);
    cards.push(
      { title: "↩️ 退款/退货待审核", count: requested, alert: requested > 0, href: "/admin/devolucoes?status=requested",
        desc: "顾客已申请、商家未审核（含仅退款与退货退款）；7天无理由窗口内尽快处理" },
      { title: "📦 退货已收到待质检", count: received, alert: received > 0, href: "/admin/devolucoes?status=received",
        desc: "寄回包裹已签收、未质检；质检通过才退款并回补库存" },
    );
  }
  if (can("agents")) {
    const [pending, identity, pixKey, domain] = await Promise.all([
      db.agentProfile.count({ where: { status: "pending" } }),
      db.agentProfile.count({ where: { identityStatus: "pending" } }),
      db.agentProfile.count({ where: { pixKeyStatus: "pending" } }),
      db.agentProfile.count({ where: { domainStatus: "pending" } }),
    ]);
    cards.push(
      { title: "👥 代理待审核", count: pending, alert: pending > 0, href: "/admin/agentes?status=pending",
        desc: "新代理注册待批准/拒绝；批准后代理首次登录强制改密" },
      { title: "🪪 代理实名/收款/域名待审", count: identity + pixKey + domain, alert: identity + pixKey + domain > 0,
        href: "/admin/agentes", desc: `实名证件 ${identity} · Pix 键变更 ${pixKey} · 自有域名 ${domain}；未通过前相关功能锁定` },
    );
  }
  if (can("system") || can("settings")) {
    let dbOk = true;
    try { await db.$queryRaw`SELECT 1`; } catch { dbOk = false; }
    const backup = getBackupStatus();
    cards.push(
      { title: "🩺 系统健康（数据库）", count: dbOk ? "正常" : "异常", alert: !dbOk, href: "/api/health",
        desc: "与 /api/health 同口径的数据库连通检查；异常时先看服务器进程与数据库文件" },
      { title: "💾 数据备份", count: backup.configured ? (backup.stale ? "已过期" : "正常") : "未配置",
        alert: !backup.configured || backup.stale, href: "/admin/configuracoes",
        desc: `${backupStatusText(backup)} 手动备份：在服务器项目目录执行 npm run backup（不在网页执行命令，防命令注入）；恢复演练 npm run backup:drill。` },
    );
  }
  if (can("system")) {
    const [riskOpen, mailFailed] = await Promise.all([
      db.riskEvent.count({ where: { status: "open" } }),
      db.emailOutbox.count({ where: { status: "failed" } }),
    ]);
    cards.push(
      { title: "🚨 风控事件待处理", count: riskOpen, alert: riskOpen > 0, href: "/admin/risco",
        desc: "自购/同设备/同IP/同支付账号等风险事件未复核；去风控页警告/冻结/封禁或忽略" },
      { title: "✉️ 邮件发送失败", count: mailFailed, alert: mailFailed > 0, href: "/admin/risco",
        desc: "发件箱 failed 记录；去风控页看失败原因，SMTP 配置在系统设置" },
    );
  }
  const unread = await db.notification.count({ where: { audience: "admin", read: false } });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black">🚨 异常预警</h1>
        <p className="text-sm text-gray-500 mt-1">待处理事项集中汇总，点卡片去对应业务页处理。只显示你权限内的类别（无权限不显示数量）。
          未读通知 <b>{unread}</b> 条，见 <a href="/admin/notificacoes" className="text-brand font-bold">🔔 通知中心</a>
          {can("system") && <>；追责查 <a href="/admin/logs" className="text-brand font-bold">📜 操作日志</a></>}。</p>
      </div>
      {cards.length === 0 && (
        <div className="border rounded-2xl p-8 bg-white text-center text-gray-400">
          你的账号没有可查看的预警类别权限；如需查看，请超级管理员在「员工子账号」追加权限。
        </div>)}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map(c => (
          <a key={c.title} href={c.href}
            className={`block border rounded-2xl p-4 bg-white hover:ring-2 transition ${c.alert ? "border-red-300 hover:ring-red-400" : "hover:ring-emerald-500"}`}>
            <div className="flex items-center justify-between gap-2">
              <b className="text-sm">{c.title}</b>
              <span className={`text-xl font-black ${c.alert ? "text-red-600" : "text-emerald-700"}`}>{c.count}</span>
            </div>
            <p className="text-xs text-gray-500 mt-2 leading-relaxed">{c.desc}</p>
            <span className="text-xs font-bold text-brand">去处理 ›</span>
          </a>))}
      </div>
      <p className="text-xs text-gray-400">口径说明：支付失败不含已取消/已退款订单；待支付超时按库存预留时限判定；低库存按 SKU 各自预警线；
        备份状态只读探查服务器 backups/ 目录最近文件时间，异地副本无法探查、需人工确认。手动备份请在服务器执行 npm run backup，本页不执行命令。</p>
    </div>
  );
}

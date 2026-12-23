import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, ROLE_LABELS } from "@/lib/pricing";
import AdminAccount from "../configuracoes/AdminAccount";
import LogoutAllButton from "./LogoutAllButton";
import TotpSetup from "./TotpSetup";
export const dynamic = "force-dynamic";

// 账号安全：所有管理员可见（菜单不受权限过滤）。显示本人账号信息，
// 改邮箱/改密复用系统设置的 AdminAccount 组件，另加「退出所有其他设备」与快捷入口。
export default async function AdminConta() {
  const user = await getCurrentUser();
  if (!user) redirect("/conta");
  if (user.role !== "admin") redirect("/");
  const fmt = (d: Date | null | undefined) =>
    d ? new Date(d).toLocaleString("zh-CN", { timeZone: "America/Sao_Paulo" }) : "-";
  const info: [string, string][] = [
    ["登录邮箱", user.email],
    ["姓名", user.name || "-"],
    ["角色", ROLE_LABELS[user.adminRole || "super"] || user.adminRole || "超级管理员（老板）"],
    ["邮箱验证状态", user.emailVerifiedAt ? `✅ 已验证（${fmt(user.emailVerifiedAt)}）` : "⚠️ 未验证"],
    ["注册时间", fmt(user.createdAt)],
  ];
  // 快捷入口：通知中心/帮助中心/异常预警所有管理员可见（预警页内按权限过滤类别）；
  // 员工子账号/系统设置/操作日志按权限显示，避免子账号点进自己没权限的页面。
  const links: [string, string, string][] = [
    ...(hasPermission(user, "system") ? [["/admin/sistema", "👥 员工子账号", "给员工开后台账号、分配角色权限"] as [string, string, string]] : []),
    ...(hasPermission(user, "settings") ? [["/admin/configuracoes", "⚙️ 系统设置", "公司信息、支付、营销渠道配置"] as [string, string, string]] : []),
    ["/admin/alertas", "🚨 异常预警", "支付失败/低库存/待审事项/备份健康汇总（按权限显示）"],
    ["/admin/notificacoes", "🔔 通知中心", "订单、代理、系统通知"],
    ...(hasPermission(user, "system") ? [["/admin/logs", "📜 操作日志", "筛选/分页查后台操作留痕"] as [string, string, string]] : []),
    ["/admin/ajuda", "❓ 帮助中心", "上线与日常运营常见问题"],
  ];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black">🔐 账号安全</h1>
        <p className="text-sm text-gray-500 mt-1">你的商家后台登录账号：改邮箱、改密码、退出其他设备都在这里。</p>
      </div>
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-black mb-2">账号信息</div>
        <dl className="text-sm divide-y">
          {info.map(([k, v]) => (
            <div key={k} className="flex flex-wrap gap-2 py-2">
              <dt className="w-28 shrink-0 text-gray-400">{k}</dt>
              <dd className="font-bold break-all">{v}</dd>
            </div>))}
        </dl>
        {!user.emailVerifiedAt && (
          <p className="text-sm text-amber-700 mt-2">邮箱尚未验证：改邮箱后验证状态会重置，请用新邮箱完成验证，避免找回密码时收不到邮件。</p>)}
      </section>
      <AdminAccount email={user.email} name={user.name} />
      <TotpSetup />
      <section className="border rounded-2xl p-4 bg-white">
        <div className="font-black">其他设备会话</div>
        <p className="text-sm text-gray-500 mt-1 mb-3">
          如果怀疑账号在别的电脑/手机上还登着，或换了设备，点下面按钮把其他设备全部踢下线；本机不用重新登录。
        </p>
        <LogoutAllButton />
      </section>
      <section>
        <div className="font-black mb-2">快捷入口</div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {links.map(([href, label, desc], i) => (
            <Link key={`${href}-${i}`} href={href} className="border rounded-2xl p-4 bg-white hover:shadow-lg transition">
              <div className="font-black">{label}</div>
              <div className="text-sm text-gray-500 mt-1">{desc}</div>
            </Link>))}
        </div>
      </section>
    </div>
  );
}

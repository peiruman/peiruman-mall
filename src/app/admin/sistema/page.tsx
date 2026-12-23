import { db } from "@/lib/db";
import { PERMISSIONS, ACTION_PERMISSIONS, ROLE_PERMISSIONS, ROLE_LABELS } from "@/lib/pricing";
import { ActionBtn } from "@/components/AdminUI";
import { AdminUserForm, AdminUserActivationBtn } from "@/components/AgentTools";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
export default async function AdminSystem() {
  const me = await requirePermission("system"); // 服务端权限守卫：无 system 权限不查数据、跳回看板
  const [users, logs] = await Promise.all([
    db.user.findMany({ where: { role: "admin" }, orderBy: { createdAt: "asc" } }),
    db.operationLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 })]);
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-black">员工子账号</h1>
      <p className="text-sm text-gray-500 mt-1">在这里给员工开后台账号：填姓名、邮箱、选角色，创建后生成一次性激活链接（48 小时有效、只显示一次），员工本人打开链接自己设置密码，管理员不再设初始密码。员工用邮箱+自己设的密码从前台「我的账户」登录后自动进商家后台，只看得到自己权限内的菜单。上传产品选「运营」，处理订单售后选「客服」，可再点选追加单项权限（含批量/退款/提现等动作级权限）。存量员工点「强制重置」后旧密码立即失效。关键操作自动记日志。</p></div>
      <div className="flex flex-wrap gap-2">
        <a href="/admin/logs" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">📜 操作日志（筛选/分页查历史）</a>
        <a href="/admin/alertas" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">🚨 异常预警汇总</a>
        <a href="/admin/notificacoes" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">🔔 通知中心</a>
        <a href="/admin/risco" className="border rounded-full px-4 py-2 text-sm font-bold bg-white hover:bg-neutral-100">🚨 风控与处罚</a>
      </div>
      <AdminUserForm permissions={[...PERMISSIONS.map(p => [p[0], p[1]]), ...ACTION_PERMISSIONS.map(p => [p[0], `动作：${p[1]}`])]} />
      <section className="space-y-2"><h2 className="font-black">现有账号</h2>
        {users.map(u => (
          <div key={u.id} className="border rounded-2xl p-3 bg-white text-sm flex flex-wrap gap-3 items-center">
            <span className="flex-1"><b>{u.name}</b> · {u.email} · {ROLE_LABELS[u.adminRole || "super"] || u.adminRole}
              <span className="text-gray-400"> · 权限 {(ROLE_PERMISSIONS[u.adminRole || "super"] || []).join(", ")}{u.permissionsJson !== "[]" ? ` + ${u.permissionsJson}` : ""}</span>
              {(u as any).staffActivationPending && <span className="ml-2 bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full text-xs">待激活（须凭激活链接设密码）</span>}
              {u.mustChangePassword && !(u as any).staffActivationPending && <span className="ml-2 bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full text-xs">下次登录须改密码</span>}</span>
            {u.id !== me.id && <AdminUserActivationBtn userId={u.id} pending={!!(u as any).staffActivationPending} />}
            {u.adminRole !== "super" && <ActionBtn body={{ action: "adminUser.delete", id: u.id }} label="删除" confirmText="确认删除该子账号？" />}
          </div>))}
      </section>
      <section className="border rounded-2xl p-4 bg-white">
        <h2 className="font-black mb-2">操作日志（最近100条速览，<a href="/admin/logs" className="text-brand">筛选/分页查全部 ›</a>）</h2>
        <div className="space-y-1 text-sm">{logs.map(l => (
          <div key={l.id} className="flex flex-wrap gap-2 justify-between border-b last:border-0 py-1">
            <span><b>{l.action}</b> <span className="text-gray-500">{l.detail}</span></span>
            <span className="text-gray-400">{l.actorName} ({l.actorRole}) · {new Date(l.createdAt).toLocaleString("zh-CN")}</span>
          </div>))}
          {logs.length === 0 && <p className="text-gray-400">暂无日志</p>}
        </div>
      </section>
    </div>
  );
}

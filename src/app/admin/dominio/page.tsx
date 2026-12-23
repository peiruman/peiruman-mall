import Link from "next/link";
import { db, getSettings, stripSecretSettings } from "@/lib/db";
import DomainForm from "./DomainForm";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// 商家域名绑定：主域名/DNS指引/解析检测/HTTPS/站点URL同步 + 代理域名审核汇总
export default async function AdminDomain() {
  await requirePermission("settings"); // 服务端权限守卫：无 settings 权限不查数据、跳回看板
  const [settings, agents] = await Promise.all([
    getSettings(),
    db.agentProfile.findMany({
      where: { customDomain: { not: null } },
      select: { id: true, storeName: true, slug: true, customDomain: true, domainStatus: true, sslStatus: true, domainRequestedAt: true },
      orderBy: { domainRequestedAt: "desc" },
    }),
  ]);
  const pending = agents.filter(a => a.domainStatus === "pending");
  const approved = agents.filter(a => a.domainStatus === "approved");
  const sslActive = agents.filter(a => a.sslStatus === "active");
  const stat = (label: string, value: string, sub: string) => (
    <div className="pm-stat"><div className="k">{label}</div><div className="v">{value}</div><div className="text-xs text-gray-500">{sub}</div></div>
  );
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">🌐 域名绑定</h1>
      <p className="text-sm text-gray-500">绑定商城主域名：填域名 → 按指引加 DNS 解析 → 检测解析与 HTTPS → 站点 URL 自动同步 SEO 与支付回调。代理自有域名在下方汇总审核。</p>
      <DomainForm settings={stripSecretSettings(settings)} />
      <section className="border rounded-3xl p-5 bg-white">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-black text-lg">👥 代理域名审核汇总</h2>
          <Link href="/admin/agentes" className="text-sm font-bold text-brand">去审核代理域名 →</Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          {stat("代理域名总数", String(agents.length), "已提交绑定")}
          {stat("⏳ 待审核", String(pending.length), "需要处理")}
          {stat("✅ 已通过", String(approved.length), "独立站已生效")}
          {stat("🔒 HTTPS 生效", String(sslActive.length), "证书已签发")}
        </div>
        {agents.length === 0
          ? <p className="text-sm text-gray-400 mt-4">暂无代理提交自有域名。代理在代理后台「独立域名」提交后会出现在这里。</p>
          : <div className="mt-4 overflow-x-auto"><table className="w-full text-sm border rounded-2xl overflow-hidden">
              <thead><tr className="bg-cream text-left"><th className="px-4 py-2.5">代理店铺</th><th className="px-4 py-2.5">域名</th><th className="px-4 py-2.5">审核状态</th><th className="px-4 py-2.5">HTTPS</th><th className="px-4 py-2.5">提交时间</th></tr></thead>
              <tbody>{agents.map(a => (
                <tr key={a.id} className="border-t">
                  <td className="px-4 py-2.5 font-semibold">{a.storeName} <span className="text-gray-400 font-normal">/loja/{a.slug}</span></td>
                  <td className="px-4 py-2.5 font-mono break-all">{a.customDomain}</td>
                  <td className="px-4 py-2.5"><span className={`font-bold px-2 py-0.5 rounded-full text-xs ${a.domainStatus === "approved" ? "bg-green-100 text-green-700" : a.domainStatus === "pending" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-600"}`}>
                    {a.domainStatus === "approved" ? "✅ 已通过" : a.domainStatus === "pending" ? "⏳ 待审核" : "已驳回"}</span></td>
                  <td className="px-4 py-2.5">{a.sslStatus === "active" ? "🔒 生效" : a.sslStatus === "failed" ? "❌ 失败" : "⏳ 待签发"}</td>
                  <td className="px-4 py-2.5 text-gray-500">{a.domainRequestedAt ? new Date(a.domainRequestedAt).toLocaleString("zh-CN") : "-"}</td>
                </tr>))}</tbody>
            </table></div>}
      </section>
    </div>
  );
}

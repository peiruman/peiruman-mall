export const metadata = { robots: { index: false, follow: false } };
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { headers } from "next/headers";
import { LEVEL_LABELS, applicationState, APPLICATION_STATES, labelOf } from "@/lib/agentApplication";
export const dynamic = "force-dynamic";
export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  let pathname = "/agent";
  try { pathname = headers().get("x-pathname") || "/agent"; } catch {}
  const next = encodeURIComponent(pathname.startsWith("/agent") ? pathname : "/agent");
  if (!user) redirect(`/conta?tab=login&next=${next}`); // 登录后回原路径
  const adminPreview = user.role === "admin"; // 管理员只读预览，真实代理用代理账号登录
  if (!adminPreview && user.role !== "agent") redirect(`/conta?tab=register&role=agent&next=${next}`); // 已登录顾客走升级代理入口
  if (!adminPreview && user.mustChangePassword) redirect("/conta/trocar-senha"); // 审核通过后首次登录强制改密，改完才进代理后台
  const zh = getLang() === "zh";
  const NAV = [["/agent", zh ? "看板" : "Painel"], ["/agent/identidade", zh ? "实名认证" : "Identidade"],
    ["/agent/produtos", zh ? "选品铺货" : "Produtos"], ["/agent/loja", zh ? "我的店铺" : "Minha loja"], ["/agent/estudio", zh ? "素材工作室" : "Estúdio"],
    ["/agent/dominio", zh ? "独立域名" : "Meu domínio"], ["/agent/marketing", zh ? "推广中心" : "Divulgação"],
    ["/agent/pedidos", zh ? "代发订单" : "Pedidos"], ["/agent/carteira", zh ? "佣金钱包" : "Carteira"], ["/agent/plano", zh ? "付费版" : "Plano Pro"],
    ["/agent/conta", zh ? "账号安全" : "Segurança da conta"]];
  const MORE = [["/agent/precos", zh ? "价格管理" : "Preços"], ["/agent/promocoes", zh ? "营销活动" : "Promoções"],
    ["/agent/materiais", zh ? "素材与AI文案" : "Materiais e IA"], ["/agent/clientes", zh ? "客户CRM" : "Clientes"],
    ["/agent/equipe", zh ? "团队招募" : "Equipe"], ["/agent/relatorios", zh ? "数据报表" : "Relatórios"],
    ["/agent/treinamento", zh ? "培训中心" : "Treinamento"],
    ["/agent/notificacoes", zh ? "通知中心" : "Notificações"], ["/agent/ajuda", zh ? "帮助中心" : "Ajuda"]];
  // 未实名：铺货/店铺/域名/推广/订单/钱包等菜单加锁标（点进去仍会提示先实名）
  const identityLocked = !adminPreview && user.agentProfile?.identityStatus !== "approved";
  const LOCKED = new Set(["/agent/produtos", "/agent/loja", "/agent/dominio", "/agent/marketing", "/agent/pedidos", "/agent/carteira", "/agent/precos", "/agent/promocoes", "/agent/equipe"]);
  const withLock = (items: string[][]) => items.map(([href, label]) =>
    [href, identityLocked && LOCKED.has(href) ? `${label} · ${zh ? "未开通" : "bloqueado"}` : label] as [string, string]);
  return <AdminShell title={zh ? "代理后台" : "Área do revendedor"} adminPreview={adminPreview}
    subtitle={adminPreview ? `${zh ? "管理员预览" : "Prévia do administrador"} · ${user.agentProfile?.storeName || (zh ? "暂无代理资料" : "sem perfil de revendedor")}` : `${user.agentProfile?.storeName} · ${labelOf(LEVEL_LABELS, user.agentProfile?.level || "bronze", zh)}`} nav={withLock(NAV)} more={withLock(MORE)}
    alert={<>{adminPreview && <div className="mx-3 mb-3 text-xs bg-black text-white rounded-xl px-3 py-2 font-bold">{zh ? "管理员预览模式（只读）：借用演示代理资料查看界面，操作不会生效；真实代理请用代理账号登录后进入代理后台。点顶栏「商家后台」返回。" : "Prévia do administrador (somente leitura): as ações não têm efeito; revendedores reais entram com a própria conta."}</div>}
        {!adminPreview && (() => { const st = applicationState(user.agentProfile); if (st === "approved") return null;
          const red = st === "rejected" || st === "suspended";
          return <Link href="/agent/identidade" className={`block mx-3 mb-3 text-xs rounded-xl px-3 py-2.5 font-bold border ${red ? "bg-red-50 text-red-700 border-red-200" : "bg-neutral-100 text-neutral-800 border-neutral-200"}`}>
            {zh ? APPLICATION_STATES[st].zh : APPLICATION_STATES[st].pt} · {zh ? "点此继续代理申请（正式铺货/公开店铺/提现认证后开通）" : "Continue seu cadastro de revendedor"}</Link>; })()}
        </>}>
    {adminPreview && !user.agentProfile
      ? <div className="border rounded-3xl bg-white p-8"><h1 className="text-xl font-black">{zh ? "暂无可预览的代理资料" : "Sem perfil de revendedor para prévia"}</h1><p className="text-sm text-neutral-500 mt-2">{zh ? "系统里还没有代理账号。先在商家后台审核通过一个代理，或用代理账号注册登录，即可查看代理后台。" : "Ainda não há revendedor aprovado. Aprove um revendedor no admin para ver esta área."}</p><Link href="/admin/agentes" className="inline-block mt-4 bg-black text-white font-bold px-5 py-2.5 rounded-full text-sm">{zh ? "去商家后台代理管理" : "Gerenciar revendedores"}</Link></div>
      : children}
  </AdminShell>;
}

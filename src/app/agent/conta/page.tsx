import Link from "next/link";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import ContaForm from "./ContaForm";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";

// 代理账号安全：账号信息一览 + 改邮箱/改密 + 退出登录/退出所有设备 + 快捷入口。
// 管理员预览（role=admin 借用代理资料）只读：展示被预览代理的信息，表单禁用，
// 避免误改管理员自己的账号。
export default async function AgentConta() {
  const user = await getCurrentUser();
  if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent/conta");
  const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const t = (z: string, p: string) => (zh ? z : p);
  const adminPreview = user.role === "admin";
  // 预览时 user 是管理员本人，邮箱/姓名要取被预览代理账号的
  const owner = adminPreview
    ? await db.user.findUnique({ where: { id: agent.userId }, select: { email: true, name: true, emailVerifiedAt: true } })
    : user;
  const level: Record<string, [string, string]> = {
    bronze: ["青铜", "Bronze"], silver: ["白银", "Prata"], gold: ["黄金", "Ouro"],
  };
  const identity: Record<string, [string, string]> = {
    unsubmitted: ["尚未提交", "Não enviado"], draft: ["草稿", "Rascunho"], pending: ["正在审核", "Em análise"], needs_supplement: ["需补充资料", "Complemento necessário"],
    approved: ["已通过", "Aprovada"], rejected: ["已驳回", "Recusada"],
  };
  const status: Record<string, [string, string]> = {
    pending: ["审核中", "Em análise"], approved: ["已通过", "Aprovada"], rejected: ["已驳回", "Recusada"],
  };
  const pick = (m: Record<string, [string, string]>, k: string) => (m[k] ? m[k][zh ? 0 : 1] : k);
  const rows: [string, React.ReactNode][] = [
    [t("登录邮箱", "E-mail de login"), owner?.email || "—"],
    [t("姓名", "Nome"), owner?.name || "—"],
    [t("店铺", "Loja"), <>{agent.storeName} <span className="text-gray-400 font-normal">/loja/{agent.slug}</span></>],
    [t("代理等级", "Nível"), pick(level, agent.level)],
    [t("账号状态", "Status da conta"), pick(status, agent.status)],
    [t("实名状态", "Identidade"), pick(identity, agent.identityStatus)],
    [t("邮箱验证", "E-mail confirmado"),
      owner?.emailVerifiedAt ? t("已验证", "Confirmado") : t("未验证（请点验证邮件链接）", "Não confirmado (clique no link do e-mail)")],
  ];
  const shortcuts: [string, string, string][] = [
    ["/agent/identidade", "", t("实名认证", "Identidade")],
    ["/agent/carteira", "", t("佣金钱包", "Carteira")],
    ["/agent/notificacoes", "", t("通知中心", "Notificações")],
    ["/agent/ajuda", "", t("帮助中心", "Ajuda")],
  ];
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-black">{t("账号安全", "Segurança da conta")}</h1>
      {adminPreview && <div className="bg-black text-white rounded-2xl px-4 py-3 text-sm font-bold">
        {t("管理员预览模式（只读）：以下为被预览代理的账号信息，改邮箱/改密已禁用，不会改动代理账号；页面底部「退出登录/退出所有设备」退的是管理员本人账号。真实代理请用代理账号登录后操作。",
          "Modo de visualização do administrador (somente leitura): alterações desativadas.")}
      </div>}
      <section className="border rounded-3xl bg-white divide-y text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-5 py-3.5">
            <span className="text-gray-400 shrink-0">{k}</span>
            <b className="text-right break-all">{v}</b>
          </div>))}
      </section>
      <ContaForm email={owner?.email || ""} zh={zh} readOnly={adminPreview} />
      <section>
        <h2 className="font-black mb-3">{t("快捷入口", "Acesso rápido")}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {shortcuts.map(([href, icon, label]) => (
            <Link key={href} href={href} className="border rounded-3xl p-4 bg-white hover:border-brand hover:shadow transition">
              <span className="text-2xl">{icon}</span>
              <b className="block mt-1 text-sm">{label}</b>
              <span className="text-xs font-bold text-emerald-700">{t("打开 →", "Abrir →")}</span>
            </Link>))}
        </div>
      </section>
    </div>
  );
}

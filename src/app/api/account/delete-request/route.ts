import { NextResponse } from "next/server";
import { db, getSettings } from "@/lib/db";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { sendMail, mailTemplate, siteBase } from "@/lib/mail";
export const dynamic = "force-dynamic";

// 买家申请注销账号：POST /api/account/delete-request { password, reason? }
// 校验本人密码后，复用现有 LGPD 数据申请（DataRequest type=delete，后台
// /admin/conformidade 可处理）+ 后台通知（audience=admin）+ 邮件确认，
// 不改 schema、不直接删号：订单/发票等依法须留存的数据由商家审核后处理，
// 钱包余额/未完结订单需先结清。管理员/代理账号拒绝走此入口（联系商家处理）。
// 已有待处理申请时幂等返回，不重复建单/发通知。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Faça login / 请先登录" }, { status: 401 });
  if (user.role === "admin" || user.role === "agent")
    return NextResponse.json({ ok: false, code: "ROLE_NOT_ALLOWED",
      error: user.role === "admin"
        ? "Conta de administrador não pode ser excluída por aqui / 管理员账号不能在此注销，请在商家后台处理"
        : "Conta de revendedor não pode ser excluída por aqui; fale com a loja / 代理账号不能在此注销（涉及佣金/店铺），请联系商家处理" },
      { status: 403 });

  const b = await req.json().catch(() => ({} as any));
  if (!verifyPassword(String(b.password || ""), user.passwordHash))
    return NextResponse.json({ ok: false, error: "Senha incorreta / 密码错误" }, { status: 400 });
  const reason = String(b.reason || "").trim().slice(0, 500);

  const existing = await db.dataRequest.findFirst({
    where: { email: user.email, type: "delete", status: "pending" },
    orderBy: { createdAt: "desc" },
  });
  if (existing)
    return NextResponse.json({ ok: true, already: true, id: existing.id,
      message: "Você já tem uma solicitação de exclusão em análise / 你已有注销申请在处理中，无需重复提交" });

  const r = await db.dataRequest.create({
    data: { type: "delete", name: user.name, email: user.email,
      detail: `[conta] userId=${user.id}${reason ? ` motivo/原因: ${reason}` : ""}`.slice(0, 500) },
  });

  // 后台通知：商家在通知中心看到，点进合规页处理 DataRequest
  await db.notification.create({ data: {
    audience: "admin", type: "account_delete_request", link: "/admin/conformidade",
    titlePt: `Exclusão de conta solicitada: ${user.email}`,
    titleZh: `买家申请注销账号：${user.email}`,
    bodyPt: `${user.name} (${user.email}) solicitou a exclusão da conta. Verifique saldo da carteira e pedidos em aberto antes de concluir. Solicitação ${r.id}.`,
    bodyZh: `${user.name}（${user.email}）申请注销账号。处理前请核对钱包余额与未完结订单；订单/发票等依法留存数据按 LGPD 处理。申请单 ${r.id}。`,
  } }).catch(() => {});

  // 邮件确认给本人；客服邮箱已配置时同步抄送商家
  const base = await siteBase().catch(() => "https://peiruman.com.br");
  const body = "Recebemos sua solicitação de exclusão de conta. Nossa equipe vai analisar (saldo da carteira e pedidos em aberto precisam ser concluídos) e você receberá a confirmação por e-mail. Dados que a lei exige guardar (pedidos/notas fiscais) são mantidos pelo prazo legal. / 已收到你的注销申请，商家审核后处理（钱包余额与未完结订单需先结清），结果会邮件通知你；订单/发票等依法须留存的数据按法定期限保留。如需撤销申请，请联系客服。";
  await sendMail(user.email, "Solicitação de exclusão de conta PEIRUMAN / 注销申请已收到",
    mailTemplate("Exclusão de conta / 注销申请", body.replace(/</g, "&lt;"), `${base}/conta`, "Minha conta / 我的账户"),
    "account_delete_request").catch(() => null);
  const supportEmail = (await getSettings().catch(() => ({} as Record<string, string>))).supportEmail?.trim();
  if (supportEmail && supportEmail.toLowerCase() !== user.email.toLowerCase())
    await sendMail(supportEmail, `Exclusão de conta solicitada: ${user.email} / 买家申请注销`,
      mailTemplate("Exclusão de conta / 注销申请",
        `${user.name} (${user.email}) solicitou a exclusão da conta. Solicitação ${r.id}.`.replace(/</g, "&lt;"),
        `${base}/admin/conformidade`, "Abrir conformidade / 打开合规页"),
      "account_delete_request_admin").catch(() => null);

  return NextResponse.json({ ok: true, id: r.id,
    message: "Solicitação recebida. Analisaremos e confirmaremos por e-mail. / 注销申请已提交，商家审核后邮件通知你；如需撤销请联系客服" });
}

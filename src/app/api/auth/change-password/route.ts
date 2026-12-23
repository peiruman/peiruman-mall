import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, verifyPassword, hashPassword, createToken, setAuthCookie } from "@/lib/auth";
import { validatePassword } from "@/lib/password";
import { createAuthToken, sendMail, mailTemplate, siteBase } from "@/lib/mail";
// 改账号/密码：校验当前密码后，可改登录邮箱和/或密码（至少改一项）。
// 新密码≥8位含字母+数字且不能与旧密码相同；tokenVersion+1 使所有旧会话失效，当前会话换新 token。
// 代理审核通过后的强制改密也走这里（只传 newPassword），成功后清除 mustChangePassword。
// 改邮箱：格式校验 + 全站唯一（小写归一），改后邮箱验证状态重置。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sem permissão / 未登录" }, { status: 403 });
  const b = await req.json().catch(() => ({} as any));
  if (String(b.currentPassword || "").length > 128 || String(b.newPassword || "").length > 128)
    return NextResponse.json({ error: "Senha muito longa / 密码过长（上限128位）" }, { status: 400 });
  if (!verifyPassword(b.currentPassword || "", user.passwordHash))
    return NextResponse.json({ error: "Senha atual incorreta / 当前密码错误" }, { status: 400 });

  const newEmail = typeof b.newEmail === "string" ? b.newEmail.trim().toLowerCase() : "";
  const emailChanged = !!newEmail && newEmail !== user.email.toLowerCase();
  const pwChanged = !!b.newPassword;
  if (!emailChanged && !pwChanged)
    return NextResponse.json({ error: "Nada para alterar / 没有要修改的内容" }, { status: 400 });
  if (emailChanged) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail))
      return NextResponse.json({ error: "E-mail inválido / 新邮箱格式不正确" }, { status: 400 });
    const taken = await db.user.findUnique({ where: { email: newEmail } });
    if (taken && taken.id !== user.id)
      return NextResponse.json({ error: "E-mail já cadastrado / 该邮箱已被其他账号使用" }, { status: 400 });
  }
  if (pwChanged) {
    const pw = validatePassword(b.newPassword);
    if (!pw.ok) return NextResponse.json({ error: pw.error, code: "WEAK_PASSWORD" }, { status: 400 });
    if (String(b.newPassword) === String(b.currentPassword || ""))
      return NextResponse.json({ error: "A nova senha deve ser diferente da atual / 新密码不能和当前密码相同", code: "SAME_PASSWORD" }, { status: 400 });
  }
  const updated = await db.user.update({ where: { id: user.id },
    data: {
      ...(pwChanged ? { passwordHash: hashPassword(String(b.newPassword)), mustChangePassword: false } : {}),
      ...(emailChanged ? { email: newEmail, emailVerifiedAt: null } : {}),
      tokenVersion: { increment: 1 },
    } });
  setAuthCookie(createToken(updated.id, updated.role, updated.tokenVersion));
  // 改邮箱后 emailVerifiedAt 已置空（钱包/订单不再按新邮箱合并），并向新邮箱发验证邮件；
  // 验证通过前钱包提现被拦截，防止改成他人邮箱冒领其钱包。
  if (emailChanged) {
    try {
      const raw = await createAuthToken(updated.id, updated.email, "verify_email", 48);
      const link = `${await siteBase()}/conta/recuperar?verify=${raw}`;
      await sendMail(updated.email, "Confirme seu novo e-mail PEIRUMAN / 验证新邮箱",
        mailTemplate("Confirme seu novo e-mail / 验证新邮箱", "Clique para confirmar o novo e-mail da sua conta. / 点击完成新邮箱验证，验证后钱包等功能恢复。", link, "Confirmar / 验证"), "verify_email", link);
    } catch {}
  }
  const what = emailChanged && pwChanged ? "账号邮箱和密码已修改" : emailChanged ? "登录邮箱已修改，下次用新邮箱登录" : "密码已修改";
  return NextResponse.json({ ok: true, email: updated.email,
    redirect: updated.role === "agent" ? "/agent" : updated.role === "admin" ? "/admin" : "/conta",
    message: `${what}${emailChanged ? "，验证邮件已发到新邮箱，验证后钱包恢复可用" : ""}，其他设备会话已失效 / Alteração salva; outras sessões foram encerradas` });
}

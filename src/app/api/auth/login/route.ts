import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword, createToken, setAuthCookie } from "@/lib/auth";
import { checkLoginTotp } from "@/lib/totp";
// 登录失败限流（15分钟窗口）：同邮箱+IP 失败5次锁定；另加账号维度锁定——
// 同邮箱不分 IP 失败10次也锁定，防轮换 XFF/IP 分布式撞库（10次阈值兼顾防恶意锁他人）。
// 用户不存在时跑 dummy scrypt 防时序枚举；密码上限128位防超长输入耗 CPU。
const DUMMY_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({} as any));
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  if (password.length > 128)
    return NextResponse.json({ error: "Senha muito longa / 密码过长（上限128位）" }, { status: 400 });
  // IP：Cloudflare 头优先；否则取 XFF 末段（最接近本站反代写入的一段，首段可被客户端伪造）
  const xff = (req.headers.get("x-forwarded-for") || "").split(",").map(s => s.trim()).filter(Boolean);
  const ip = (req.headers.get("cf-connecting-ip") || "").trim() || xff[xff.length - 1] || req.headers.get("x-real-ip") || "local";
  const since = new Date(Date.now() - 15 * 60000);
  const [fails, accountFails] = await Promise.all([
    db.loginAttempt.count({ where: { email, ip, success: false, createdAt: { gte: since } } }),
    db.loginAttempt.count({ where: { email, success: false, createdAt: { gte: since } } }),
  ]);
  if (fails >= 5 || accountFails >= 10)
    return NextResponse.json({ error: "Muitas tentativas. Aguarde 15 minutos / 登录失败次数过多，请15分钟后再试", code: "LOGIN_LOCKED" }, { status: 429 });
  const leftAfterFail = Math.max(0, Math.min(5 - fails, 10 - accountFails) - 1);
  const user = await db.user.findUnique({ where: { email } });
  const passwordOk = verifyPassword(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !passwordOk) {
    await db.loginAttempt.create({ data: { email, ip, success: false } }).catch(() => {});
    return NextResponse.json({ error: `E-mail ou senha incorretos / 邮箱或密码错误（还可尝试 ${leftAfterFail} 次）` }, { status: 401 });
  }
  if ((user as any).staffActivationPending)
    return NextResponse.json({ error: "Conta aguardando ativação / 账号待激活，请用超级管理员发的一次性激活链接设置密码后再登录", code: "STAFF_ACTIVATION_PENDING" }, { status: 403 });
  if ((user as any).disabledAt)
    return NextResponse.json({ error: "Conta desativada. Fale com o suporte. / 账号已被禁用，请联系客服", code: "ACCOUNT_DISABLED" }, { status: 403 });
  // TOTP 双重验证（仅已启用的账号，默认关闭）：密码正确后校验。未带验证码只提示输入，
  // 不计登录失败、不发 cookie；验证码/恢复码错误计失败并参与上方锁定计数；恢复码用一次作废。
  const totp = await checkLoginTotp(user.id, b.totp);
  if (totp === "need")
    return NextResponse.json({ needTotp: true, error: "Digite o código de 6 dígitos do autenticador / 请输入验证器App的6位验证码" });
  if (totp === "bad") {
    await db.loginAttempt.create({ data: { email, ip, success: false } }).catch(() => {});
    return NextResponse.json({ needTotp: true, error: `Código incorreto / 验证码不正确（还可尝试 ${leftAfterFail} 次）` }, { status: 401 });
  }
  await db.loginAttempt.create({ data: { email, ip, success: true } }).catch(() => {});
  await db.loginAttempt.deleteMany({ where: { email, success: false } }).catch(() => {}); // 登录成功清账号维度失败计数
  setAuthCookie(createToken(user.id, user.role, user.tokenVersion));
  // 代理审核通过后首次登录：先强制改密（强度校验），改完才进代理后台
  if (user.mustChangePassword)
    return NextResponse.json({ ok: true, mustChangePassword: true, redirect: "/conta/trocar-senha" });
  return NextResponse.json({ ok: true, redirect: user.role === "admin" ? "/admin" : user.role === "agent" ? "/agent" : "/" });
}

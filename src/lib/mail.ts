// 邮件体系：SMTP 配置（后台设置 smtpHost/smtpPort/smtpUser/smtpPassword/smtpFrom 或 .env SMTP_*）
// 未配置时只在 EmailOutbox 记元数据并标注演示未真发；正文/令牌链接一律不落库（R-A10）。
import crypto from "crypto";
import net from "net";
import tls from "tls";
import { db, getSettings } from "./db";

export async function mailConfig() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const clean = (v?: string) => String(v || "").trim().replace(/^["']|["']$/g, "");
  const fromRaw = clean(s.smtpFrom || process.env.SMTP_FROM || s.smtpUser || process.env.SMTP_USER) || "no-reply@peiruman.com.br";
  const m = fromRaw.match(/<([^>\s]+@[^>\s]+)>/);
  return {
    host: clean(s.smtpHost || process.env.SMTP_HOST),
    port: parseInt(clean(s.smtpPort || process.env.SMTP_PORT) || "587") || 587,
    user: clean(s.smtpUser || process.env.SMTP_USER),
    password: clean(s.smtpPassword || process.env.SMTP_PASSWORD),
    from: (m ? m[1] : fromRaw).trim(),
    secure: clean(s.smtpSecure || process.env.SMTP_SECURE) === "1",
    replyTo: clean(s.supportEmail || process.env.SMTP_REPLY_TO),
    source: s.smtpHost ? "后台设置" : process.env.SMTP_HOST ? "服务器 .env" : "未配置",
  };
}
export function explainMailError(error: string) {
  const e = String(error || "");
  if (/535|authentication failed|invalid login|bad credentials/i.test(e)) return "SMTP 账号或密码错误：Resend 账号必须填 resend，密码填 API Key（不是邮箱密码），并确认 Key 未被删除。";
  if (/domain.*not verified|not verified.*domain|from.*not.*allowed|sender.*not.*verified|550.*domain/i.test(e)) return "发件域名未在 Resend 验证，或发件邮箱不属于已验证域名：去 Resend Domains 确认 peiruman.com.br 为 Verified，DNS 记录为 DNS only。";
  if (/530|STARTTLS/i.test(e)) return "服务器要求先 STARTTLS：端口用 587、SSL 留空（不要填1）。";
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(e)) return "连不上 SMTP 服务器：核对服务器 smtp.resend.com、端口 587，及 VPS 出站端口是否被防火墙拦截。";
  if (/suppressed|bounce|blocked|spam|complaint/i.test(e)) return "收件地址可能被服务商抑制/退信/投诉拦截：换一个邮箱测试，并在 Resend 后台查该地址的投递记录。";
  if (/450|451|452|rate|limit|too many/i.test(e)) return "服务商限流或临时拒绝：等几分钟再发，不要连续点重发。";
  if (/550|551|553|recipient|mailbox unavailable|user unknown/i.test(e)) return "收件地址被拒：核对邮箱拼写，或该邮箱不存在/已停用。";
  if (/certificate|TLS|SSL|handshake/i.test(e)) return "TLS 握手失败：587 端口 SSL 留空走 STARTTLS；465 端口才填 SSL=1，两者不要混。";
  return "服务商拒绝或连接异常：把原始错误对照 Resend 后台投递记录排查。";
}
export async function mailDiagnostics() {
  const cfg = await mailConfig();
  const isResend = /resend\.com$/i.test(cfg.host);
  const fromDomain = cfg.from.split("@")[1] || "";
  const checks = [
    { label: "SMTP 服务器", ok: !!cfg.host, detail: cfg.host ? `${cfg.host}:${cfg.port}（来源：${cfg.source}）` : "未填，邮件只进演示发件箱不真发" },
    { label: "SMTP 账号", ok: !!cfg.user && (!isResend || cfg.user === "resend"), detail: !cfg.user ? "未填" : isResend && cfg.user !== "resend" ? `当前填的是 ${cfg.user}，Resend 必须填 resend` : cfg.user },
    { label: "SMTP 密码/API Key", ok: !!cfg.password, detail: cfg.password ? "已设置（不回显）" : "未填，Resend 填 API Key" },
    { label: "发件邮箱", ok: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.from), detail: cfg.from },
    { label: "发件域名", ok: fromDomain === "peiruman.com.br", detail: fromDomain === "peiruman.com.br" ? "peiruman.com.br（仍需 Resend 后台显示 Verified）" : `${fromDomain || "无"}，与已验证域名不一致会被拒` },
    { label: "端口/加密", ok: (cfg.port === 587 && !cfg.secure) || (cfg.port === 465 && cfg.secure) || (cfg.port === 2587 && !cfg.secure),
      detail: cfg.port === 587 ? "587 + STARTTLS（SSL 留空）" : cfg.port === 465 ? "465 + SSL（须填1）" : `${cfg.port}，Resend 推荐 587` },
  ];
  const since = new Date(Date.now() - 24 * 3600e3);
  const [recent, verify24] = await Promise.all([
    db.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 20,
      select: { toEmail: true, subject: true, purpose: true, status: true, error: true, createdAt: true, sentAt: true } }),
    db.emailOutbox.groupBy({ by: ["status"], where: { purpose: "verify_email", createdAt: { gt: since } }, _count: { _all: true } }),
  ]);
  return { complete: checks.every(c => c.ok), checks,
    verify24h: Object.fromEntries(verify24.map(r => [r.status, r._count._all])),
    recent: recent.map(r => ({ ...r, errorZh: r.error ? explainMailError(r.error) : "" })) };
}
export async function createAuthToken(userId: string, email: string, purpose: string, hours = 24) {
  const raw = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(raw).digest("hex");
  // 发新废旧：同用户同用途旧令牌立即失效，避免多条重置/验证链接同时有效
  await db.$transaction([
    db.authToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } }),
    db.authToken.create({ data: { userId, email: email.toLowerCase(), purpose, tokenHash, expiresAt: new Date(Date.now() + hours * 3600e3) } }),
  ]);
  return raw;
}
export async function consumeAuthToken(raw: string, purpose: string) {
  const tokenHash = crypto.createHash("sha256").update(String(raw || "")).digest("hex");
  // 原子消费：updateMany 带 usedAt=null 条件，并发下只有一个请求能成功
  const r = await db.authToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (r.count !== 1) return null;
  return db.authToken.findUnique({ where: { tokenHash } });
}
function smtpSend(cfg: any, to: string, subject: string, html: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let sock: any = cfg.secure || cfg.port === 465
      ? tls.connect(cfg.port, cfg.host, { servername: cfg.host })
      : net.connect(cfg.port, cfg.host);
    let buf = ""; let lines: string[] = []; let waiters: ((l: string[]) => void)[] = []; let settled = false;
    const fail = (e: any) => { if (settled) return; settled = true; clearTimeout(timer); try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error(`SMTP timeout connecting ${cfg.host}:${cfg.port}`)), 20000);
    const attach = (s: any) => {
      s.setEncoding("utf8");
      s.on("data", (d: string) => { buf += d; const parts = buf.split("\r\n"); buf = parts.pop() || "";
        for (const line of parts) { lines.push(line);
          if (/^\d{3} /.test(line)) { const done = lines; lines = []; const w = waiters.shift(); if (w) w(done); } } });
      s.on("error", fail);
    };
    attach(sock);
    const readReply = () => new Promise<string[]>((res) => waiters.push(res));
    const cmd = async (c?: string) => {
      const replyP = readReply();
      if (c !== undefined) sock.write(c + "\r\n");
      const reply = await replyP;
      const code = parseInt(reply[reply.length - 1].slice(0, 3));
      if (code >= 400) throw new Error(reply.join(" | "));
      return reply;
    };
    (async () => {
      await cmd(); // greeting 220
      let ehlo = await cmd(`EHLO peiruman.com.br`);
      const implicit = cfg.secure || cfg.port === 465;
      // Resend/SES/Zoho 587 必须先 STARTTLS 再 AUTH，明文 AUTH 会被拒（530 Must issue a STARTTLS command first）
      if (!implicit && (ehlo.some(l => /STARTTLS/i.test(l)) || cfg.port === 587 || cfg.port === 2587)) {
        await cmd("STARTTLS");
        sock.removeAllListeners("data"); sock.removeAllListeners("error");
        sock = tls.connect({ socket: sock, servername: cfg.host });
        await new Promise<void>((res, rej) => { sock.once("secureConnect", res); sock.once("error", rej); });
        buf = ""; lines = []; waiters = []; attach(sock);
        ehlo = await cmd(`EHLO peiruman.com.br`);
      }
      if (cfg.user) {
        if (ehlo.some(l => /AUTH.*PLAIN/i.test(l))) {
          await cmd("AUTH PLAIN " + Buffer.from(`\0${cfg.user}\0${cfg.password}`).toString("base64"));
        } else {
          await cmd("AUTH LOGIN");
          await cmd(Buffer.from(cfg.user).toString("base64"));
          await cmd(Buffer.from(cfg.password).toString("base64"));
        }
      }
      await cmd(`MAIL FROM:<${cfg.from}>`);
      await cmd(`RCPT TO:<${to}>`);
      await cmd("DATA");
      const boundary = "pm_" + Math.random().toString(36).slice(2);
      const text = html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim();
      const enc = (t: string) => t.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
      const msg = [`From: PEIRUMAN <${cfg.from}>`, `To: ${to}`,
        ...(cfg.replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.replyTo) ? [`Reply-To: ${cfg.replyTo}`] : []),
        `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@peiruman.com.br>`,
        "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
        `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: 8bit", "", enc(text), "",
        `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: 8bit", "", enc(html), "",
        `--${boundary}--`, "."].join("\r\n");
      const accepted = await cmd(msg);
      try { await cmd("QUIT"); } catch {}
      settled = true; clearTimeout(timer); sock.end(); resolve(accepted.join(" | ").slice(0, 300));
    })().catch(fail);
  });
}
// 含一次性令牌/持票链接的敏感用途：重置/验证/激活链接、弃购挽回、草稿付款、礼品卡码。
// 这些链接绝不落发件箱、绝不回传调用方（防低权限后台账号读发件箱提权/冒领）。
const SENSITIVE_MAIL_PURPOSES = new Set(["reset_password", "verify_email", "staff_activation",
  "abandoned_cart", "draft_order", "gift_card"]);
export async function sendMail(to: string, subject: string, html: string, purpose = "general", demoLink?: string) {
  const cfg = await mailConfig();
  // 安全（R-A10）：邮件正文与 demoLink 一律不落库（无论 SMTP 是否配置）。
  // 正文常含重置/验证令牌或持票付款链接，落库即等于给能看发件箱的员工发提权链接；
  // 发件箱只留收件人/主题/用途/状态/错误等元数据供排查。存量已落库的由迁移脚本清除。
  const demoMode = !cfg.host;
  const row = await db.emailOutbox.create({ data: { toEmail: to.toLowerCase(), subject,
    bodyHtml: "", bodyText: "", purpose, demoLink: null, status: "queued" } });
  if (demoMode) {
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "demo", error: "SMTP não configurado / SMTP 未配置，邮件未真发" } });
    console.warn(`[mail] demo (SMTP未配置) to=${to} purpose=${purpose}`);
    // 敏感用途不回传链接；非敏感演示链接只回给本次调用方（如后台草稿订单当场展示），不落库不进日志
    return { ok: true, demo: true, id: row.id, demoLink: SENSITIVE_MAIL_PURPOSES.has(purpose) ? undefined : demoLink };
  }
  if (!cfg.user || !cfg.password) {
    const error = "SMTP conta/senha vazia / SMTP 账号或密码未填（Resend 账号填 resend，密码填 API Key）";
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "failed", error } });
    console.error(`[mail] failed to=${to} purpose=${purpose} host=${cfg.host}:${cfg.port} error=${error}`);
    return { ok: false, demo: false, id: row.id, error };
  }
  try { const providerResponse = await smtpSend(cfg, to, subject, html);
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "sent", sentAt: new Date(), error: null, bodyHtml: "", bodyText: "", demoLink: null } });
    console.log(`[mail] sent to=${to} purpose=${purpose} host=${cfg.host}:${cfg.port} from=${cfg.from}`);
    return { ok: true, demo: false, id: row.id, providerResponse };
  } catch (e: any) {
    const error = String(e?.message || e);
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "failed", error: error.slice(0, 500) } });
    console.error(`[mail] failed to=${to} purpose=${purpose} host=${cfg.host}:${cfg.port} from=${cfg.from} error=${error}`);
    return { ok: false, demo: false, id: row.id, error, errorZh: explainMailError(error) };
  }
}
export function mailTemplate(title: string, body: string, link: string, btn: string, showRawLink = true) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px">
  <h2 style="color:#0f5c40">PEIRUMAN</h2><h3>${title}</h3><p>${body}</p>
  <p><a href="${link}" style="background:#0f5c40;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">${btn}</a></p>
  ${showRawLink ? `<p style="color:#888;font-size:12px">${link}</p>` : `<p style="color:#888;font-size:12px">PEIRUMAN · peiruman.com.br</p>`}</div>`;
}
export async function siteBase() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  return (s.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://peiruman.com.br" : "http://localhost:3000")).replace(/\/$/, "");
}

// 注册/重发验证邮件统一入口：48 小时有效，中葡主题正文，含垃圾箱提示
export async function sendVerificationEmail(userId: string, email: string) {
  const raw = await createAuthToken(userId, email, "verify_email", 48);
  const link = `${await siteBase()}/conta/recuperar?verify=${raw}`;
  const r = await sendMail(email,
    "Confirme seu e-mail na PEIRUMAN",
    mailTemplate("Confirme seu e-mail / 验证邮箱",
      "Obrigado por se cadastrar na PEIRUMAN. Toque no botão abaixo para confirmar seu e-mail. O link vale por 48 horas. Se você não fez este cadastro, ignore esta mensagem.<br><br>感谢注册 PEIRUMAN，点击下方按钮完成邮箱验证，链接 48 小时内有效。如非本人注册，请忽略本邮件。",
      link, "Confirmar e-mail / 验证邮箱", false), "verify_email", link);
  return r;
}
// 后台/找回密码共用：重置链接 2 小时有效
export async function sendPasswordResetEmail(userId: string, email: string) {
  const raw = await createAuthToken(userId, email, "reset_password", 2);
  const link = `${await siteBase()}/conta/recuperar?token=${raw}`;
  return sendMail(email, "Redefinir senha PEIRUMAN / 重置密码",
    mailTemplate("Redefinir senha / 重置密码",
      "Clique para criar nova senha (válido 2h). Se você não pediu, ignore esta mensagem.<br><br>点击设置新密码（2小时有效）。如非本人操作，请忽略本邮件。",
      link, "Redefinir / 重置", false), "reset_password", link);
}
export function mailFailureMessage(r: { ok: boolean; demo?: boolean }) {
  if (r.demo) return "O envio de e-mail ainda não está ativo na loja. Avise o suporte. / 商城邮件发送尚未开通，请联系客服处理验证。";
  return "Não foi possível enviar o e-mail de confirmação agora. Tente reenviar em instantes ou fale com o suporte. / 验证邮件发送失败，请稍后点重发，或联系客服。";
}

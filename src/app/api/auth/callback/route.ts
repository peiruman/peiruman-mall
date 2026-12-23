import { NextResponse } from "next/server";
import { db, getSettings, saveSetting } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import crypto from "crypto";
import { cookies } from "next/headers";

// 社交登录回调（Meta 企业版 Facebook 登录 / Instagram API 配置）
// Meta 开发者后台「定制 Instagram 用例 → 配置你的应用 → 注册新的跳转网址」填：
//   https://peiruman.com.br/api/auth/callback
// 流程：Meta 生成登录网址 → 商家打开授权 → Meta 跳回本页带 ?code=...
// 本页用后台「系统设置-营销与像素」的 Meta App ID / App Secret 把 code 换成
// 系统用户访问口令（SUAT，永不过期），自动保存，并顺带拉取 Facebook 主页
// Token 与 Instagram 商业账号 ID 存入后台设置，省去手工复制。
// 安全：只有已登录且有 settings 权限的商家管理员才能换令牌并保存；
// GET 带 code 只展示确认页，必须本人点击按钮 POST 提交 code 才换令牌，
// 防 CSRF 诱导管理员浏览器打开他人授权链接覆盖店铺社交令牌（流程多一次点击）。
// 令牌永不写日志/通知/页面。

const GRAPH = "https://graph.facebook.com/v21.0";

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

function page(title: string, bodyHtml: string, status = 200) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)} · PEIRUMAN</title>
<style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f6f6f4;color:#111;margin:0;padding:32px 16px}
.card{max-width:560px;margin:0 auto;background:#fff;border:1px solid #e5e5e0;border-radius:20px;padding:28px}
h1{font-size:22px;margin:0 0 12px}p{line-height:1.7;color:#444}code{background:#f0f0ec;padding:2px 6px;border-radius:6px;word-break:break-all}
button.btn{border:0;cursor:pointer;font-size:15px}a.btn,button.btn{display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;margin:8px 8px 0 0}
a.ghost{background:#fff;color:#111;border:1px solid #ccc}.ok{color:#137333}.err{color:#b3261e}ul{line-height:1.9;color:#444}</style>
</head><body><div class="card">${bodyHtml}</div></body></html>`;
  return new NextResponse(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function notifyAdmin(ok: boolean, detailZh: string, detailPt: string) {
  if (!ok) { // 错误通知去重：同日同类只记一条，防未授权请求刷爆通知中心
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const dup = await db.notification.findFirst({ where: { audience: "admin", type: "social_auth_fail", createdAt: { gte: dayStart } }, select: { id: true } }).catch(() => null);
    if (dup) return;
  }
  await db.notification.create({
    data: {
      audience: "admin", type: ok ? "social_auth_ok" : "social_auth_fail", link: "/admin/configuracoes",
      titleZh: ok ? "✅ Meta 社交授权成功" : "⚠️ Meta 社交授权未完成",
      titlePt: ok ? "✅ Autorização Meta concluída" : "⚠️ Autorização Meta não concluída",
      bodyZh: detailZh, bodyPt: detailPt,
    },
  }).catch(() => {});
}

async function saveSocialSetting(key: string, value: string) {
  if (!value) return;
  await saveSetting(key, value); // 密钥类键自动加密落库（lib/db saveSetting）
}

function redirectUri(req: Request, s: Record<string, string>) {
  // 换令牌时 redirect_uri 必须与 Meta 注册的跳转网址逐字一致
  const configured = (s.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  if (configured.startsWith("https://")) return `${configured}/api/auth/callback`;
  const proto = (req.headers.get("x-forwarded-proto") || "https").split(",")[0].trim();
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "peiruman.com.br";
  return `${proto}://${host}/api/auth/callback`;
}

async function requireSettingsAdmin() {
  const user = await getCurrentUser().catch(() => null);
  return user && user.role === "admin" && hasPermission(user, "settings") ? user : null;
}

export async function GET(req: Request) {

  const url = new URL(req.url);
  const code = url.searchParams.get("code") || "";
  const error = url.searchParams.get("error") || "";
  const errorDesc = url.searchParams.get("error_description") || url.searchParams.get("error_reason") || "";
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const uri = redirectUri(req, s);

  // 直接打开（无 code 无 error）：说明页，方便核对 Meta 里要填的跳转网址
  if (!code && !error) {
    return page("社交登录回调", `
      <h1>社交登录回调页 ✓</h1>
      <p>这是 PEIRUMAN 的 Meta（Facebook / Instagram）授权回调地址。在 Meta 开发者后台
      「定制 Instagram 用例 → 配置你的应用 → 注册新的跳转网址」里填这一条：</p>
      <p><code>${esc(uri)}</code></p>
      <p>保存后 Meta 会生成登录网址；请在<b>已登录商家后台的浏览器</b>打开那个网址授权，
      授权完成会自动跳回这里并保存令牌。</p>
      <p>Esta é a URL de retorno da autorização Meta. Registre-a no painel de desenvolvedores
      e abra o link de login gerado no navegador já logado no painel da loja.</p>
      <a class="btn" href="/admin/configuracoes">去商家后台系统设置</a>
      <a class="btn ghost" href="/">回店铺首页</a>`);
  }

  if (error) {
    console.error(`[social callback] Meta 返回错误 error=${error} desc=${errorDesc.slice(0, 200)}`);
    await notifyAdmin(false, `Meta 授权被取消或失败：${error} ${errorDesc}`.slice(0, 300),
      `Autorização Meta cancelada ou falhou: ${error} ${errorDesc}`.slice(0, 300));
    return page("授权未完成", `
      <h1 class="err">授权未完成</h1>
      <p>Meta 返回：<code>${esc(error)}</code>${errorDesc ? ` — ${esc(errorDesc)}` : ""}</p>
      <p>如果是你点了取消，重新打开 Meta 生成的登录网址再授权一次即可；
      如果反复失败，把这页截图发给技术支持。</p>
      <a class="btn" href="/admin/configuracoes">回商家后台</a>`, 400);
  }

  // 带 code：先校验 settings 权限，再展示确认页（不在 GET 里换令牌，防 CSRF 诱导）
  const user = await requireSettingsAdmin();
  if (!user) {
    console.error("[social callback] 收到 code 但当前浏览器未登录商家后台或无 settings 权限，未换令牌");
    return page("请先登录商家后台", `
      <h1>差一步：先登录商家后台</h1>
      <p>已收到 Meta 的授权，但这个浏览器还没登录 PEIRUMAN 商家后台（或账号没有系统设置权限），
      为防止令牌被他人覆盖，本次没有保存。</p>
      <p>请先用有系统设置权限的管理员账号登录商家后台，然后<b>重新打开 Meta 生成的登录网址</b>再授权一次
      （授权码只能用一次且很快过期，不能刷新本页）。</p>
      <a class="btn" href="/conta?next=/admin/configuracoes">登录商家后台</a>`, 401);
  }
  const nonce = crypto.randomBytes(24).toString("base64url");
  cookies().set("pm_social_confirm", nonce, { httpOnly: true, path: "/api/auth/callback", maxAge: 600, sameSite: "lax",
    secure: (process.env.NEXT_PUBLIC_SITE_URL || "").toLowerCase().startsWith("https://") });
  return page("确认保存 Meta 授权", `
    <h1>确认保存这次 Meta 授权？</h1>
    <p>已收到 Meta（Facebook / Instagram）的授权码。点击下面按钮后，系统会把授权码换成
    系统用户令牌并保存到商家后台，<b>覆盖之前保存的社交令牌</b>。</p>
    <p>如果你刚刚没有在 Meta 授权，或者这个链接是别人发给你的，请直接关闭本页，不要点击。</p>
    <p>Confirme para salvar a autorização Meta. Se você não iniciou esta autorização, feche a página.</p>
    <form method="POST" action="/api/auth/callback">
      <input type="hidden" name="code" value="${esc(code)}">
      <input type="hidden" name="nonce" value="${esc(nonce)}">
      <button class="btn" type="submit">确认保存授权 / Confirmar</button>
    </form>
    <a class="btn ghost" href="/admin/configuracoes">取消，回商家后台</a>`);
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const code = String(form?.get("code") || "");
  const nonce = String(form?.get("nonce") || "");
  const cookieNonce = cookies().get("pm_social_confirm")?.value || "";
  cookies().delete("pm_social_confirm");
  const user = await requireSettingsAdmin();
  if (!user)
    return page("请先登录商家后台", `<h1>登录状态已失效</h1><p>请重新登录商家后台，再重新打开 Meta 生成的登录网址授权一次。</p>
      <a class="btn" href="/conta?next=/admin/configuracoes">登录商家后台</a>`, 401);
  if (!code || !nonce || !cookieNonce || nonce.length !== cookieNonce.length ||
      !crypto.timingSafeEqual(Buffer.from(nonce), Buffer.from(cookieNonce)))
    return page("确认已过期", `<h1 class="err">确认已过期或无效</h1>
      <p>请重新打开 Meta 生成的登录网址授权一次，并在确认页点击按钮保存。</p>
      <a class="btn" href="/admin/configuracoes">回商家后台</a>`, 400);
  return exchangeCode(req, code);
}

async function exchangeCode(req: Request, code: string) {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const uri = redirectUri(req, s);
  const appId = (s.metaAppId || process.env.META_APP_ID || process.env.FACEBOOK_APP_ID || "").trim();
  const appSecret = (s.metaAppSecret || s.whatsappAppSecret || process.env.META_APP_SECRET || process.env.FACEBOOK_APP_SECRET || "").trim();
  if (!appId || !appSecret) {
    console.error("[social callback] 后台未填 Meta App ID / App Secret，无法换令牌");
    await notifyAdmin(false, "收到 Meta 授权，但后台未填 Meta App ID / App Secret，令牌未保存。填好后重新打开 Meta 登录网址授权。",
      "Autorização recebida, mas faltam Meta App ID / App Secret nas configurações.");
    return page("还差 App ID 和密钥", `
      <h1>还差一步：填 App ID 和 App Secret</h1>
      <p>已收到 Meta 授权，但后台还没填应用编号和密钥，换不了令牌。</p>
      <ul>
        <li>Meta 开发者后台 → 你的应用 → 应用设置 → 基本：复制「应用编号」和「应用密钥」</li>
        <li>填到商家后台「系统设置 → 营销与像素」的 Meta App ID / Meta App Secret，保存</li>
        <li>重新打开 Meta 生成的登录网址再授权一次（授权码只能用一次）</li>
      </ul>
      <a class="btn" href="/admin/configuracoes">去填 App ID / Secret</a>`, 400);
  }

  // code → 系统用户访问口令（SUAT）
  let token = "", expiresIn = 0;
  try {
    const qs = new URLSearchParams({ client_id: appId, redirect_uri: uri, client_secret: appSecret, code });
    const res = await fetch(`${GRAPH}/oauth/access_token?${qs}`, { cache: "no-store" });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      console.error(`[social callback] 换令牌失败：${msg}`);
      await notifyAdmin(false, `Meta 授权码换令牌失败：${msg}。常见原因：跳转网址与 Meta 注册的不一致、授权码过期（重新授权即可）。`,
        `Falha ao trocar o código por token: ${msg}`);
      return page("换令牌失败", `
        <h1 class="err">换令牌失败</h1>
        <p>Meta 返回：${esc(msg)}</p>
        <p>最常见原因是 Meta 里注册的跳转网址和 <code>${esc(uri)}</code> 不一致，
        或授权码已过期。核对后重新打开 Meta 登录网址授权一次。</p>
        <a class="btn" href="/admin/configuracoes">回商家后台</a>`, 502);
    }
    token = String(data.access_token);
    expiresIn = Number(data.expires_in || 0);
  } catch (e: any) {
    console.error(`[social callback] 换令牌网络错误：${e?.message || e}`);
    return page("网络错误", `<h1 class="err">连接 Meta 失败</h1><p>请稍后重新打开 Meta 登录网址授权一次。</p>
      <a class="btn" href="/admin/configuracoes">回商家后台</a>`, 502);
  }

  await saveSocialSetting("metaSystemUserToken", token);
  await saveSocialSetting("metaTokenSavedAt", new Date().toISOString());
  if (expiresIn > 0) await saveSocialSetting("metaTokenExpiresAt", new Date(Date.now() + expiresIn * 1000).toISOString());

  // 顺带拉取主页 Token + Instagram 商业账号 ID（失败不影响主令牌已保存）
  const saved: string[] = ["Meta 系统用户令牌（永不过期）已保存"];
  try {
    const qs = new URLSearchParams({
      fields: "id,name,access_token,instagram_business_account{id,username}",
      access_token: token,
    });
    const res = await fetch(`${GRAPH}/me/accounts?${qs}`, { cache: "no-store" });
    const data: any = await res.json().catch(() => ({}));
    const pages: any[] = Array.isArray(data?.data) ? data.data : [];
    const page0 = pages.find(p => p.instagram_business_account?.id) || pages[0];
    if (page0) {
      await saveSocialSetting("facebookPageId", String(page0.id || ""));
      if (page0.access_token) { await saveSocialSetting("facebookPageToken", String(page0.access_token)); saved.push(`Facebook 主页 Token 已保存（${page0.name || page0.id}）`); }
      const ig = page0.instagram_business_account;
      if (ig?.id) {
        await saveSocialSetting("instagramAccountId", String(ig.id));
        if (ig.username) await saveSocialSetting("instagramUsername", String(ig.username));
        saved.push(`Instagram 商业账号 ID 已保存${ig.username ? `（@${ig.username}）` : ""}`);
      } else {
        saved.push("未发现绑定的 Instagram 商业账号：请确认 IG 已转商业账号并绑定到 Facebook 主页");
      }
    } else {
      saved.push("未拉到 Facebook 主页：请确认授权时勾选了主页和 Instagram 账号");
    }
  } catch (e: any) {
    console.error(`[social callback] 拉主页/IG 失败（主令牌已保存）：${e?.message || e}`);
    saved.push("主页/Instagram 信息拉取失败，主令牌已保存，可稍后重新授权补拉");
  }

  console.info("[social callback] 授权成功，令牌已保存 ✓");
  await notifyAdmin(true, saved.join("；"), "Token do sistema Meta salvo; veja as configurações de marketing.");
  return page("授权成功", `
    <h1 class="ok">授权成功 ✓</h1>
    <ul>${saved.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <p>令牌已存入商家后台「系统设置 → 营销与像素」，之后网站发帖/回消息会自动使用，不用再手工复制。</p>
    <p>Autorização concluída. O token foi salvo nas configurações da loja.</p>
    <a class="btn" href="/admin/configuracoes">回商家后台查看</a>
    <a class="btn ghost" href="/">回店铺首页</a>`);
}

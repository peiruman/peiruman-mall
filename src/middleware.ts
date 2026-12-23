import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// 代理独立域名：自定义 Host 访问根路径时渲染对应代理店铺。
// 主站域名用 MAIN_HOSTS（逗号分隔）配置；本地模拟：http://localhost:3000/?domain=www.minhaloja.com.br
const hits = new Map<string, { n: number; reset: number }>();
function clientIp(req: NextRequest) {
  // Cloudflare 在前时 cf-connecting-ip 是真实访客 IP；否则取 XFF 末段
  // （最接近本机反代追加的那一段，客户端伪造的前段不采信；Nginx 样例会把
  // XFF 覆盖为 $remote_addr，见 deploy/nginx.conf.example）。
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = (req.headers.get("x-forwarded-for") || "").split(",").map(s => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : "local";
}
function rateLimited(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (p === "/api/auth/me") return false;
  const write = req.method !== "GET" && req.method !== "HEAD";
  const limit = p.startsWith("/api/whatsapp/webhook") || p.startsWith("/api/payments/webhook") ? 60 // webhook 60/分：足够 MP/Meta 正常回调与重试，又挡灌水
    : p.startsWith("/api/ai") ? 20
    : p.startsWith("/api/account") ? 60
    : write && (p.startsWith("/api/admin") || p.startsWith("/api/agent")) ? 120 // 后台/代理写操作
    : p.startsWith("/api/auth/register") ? 10 // 防机器人批量注册：同IP每分钟10次
    : p.startsWith("/api/auth/login") ? 15
    : p.startsWith("/api/auth/forgot") || p.startsWith("/api/auth/reset") ? 5
    : p.startsWith("/api/auth/captcha") ? 30
    : p.startsWith("/api/orders/quote") ? 120
    : p === "/api/orders" ? 20 // 下单限流，防刷单占库存
    : p.startsWith("/api/orders") || p.startsWith("/api/returns") ? 30
    : p.startsWith("/api/coupons") || p.startsWith("/api/track") || p.startsWith("/api/search") ? 60
    : p.startsWith("/api/reviews") || p.startsWith("/api/newsletter") ? 10
    : p.startsWith("/api/gift-cards") || p.startsWith("/api/data-request") || p.startsWith("/api/cart") ? 30
    : p.startsWith("/api/upload") ? 60
    : p.startsWith("/api/auth") ? 30 : 0;
  if (!limit) return false;
  if (req.method === "GET" && p.startsWith("/api/search")) return false;
  // key 用路径前 3 段模板化：/api/account/orders/<code> 与换 code 轮换子路径共用同一桶
  const bucket = "/" + p.split("/").filter(Boolean).slice(0, 3).join("/");
  const key = `${clientIp(req)}:${bucket}`;
  const now = Date.now();
  if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k); // 防内存膨胀
  const cur = hits.get(key);
  if (!cur || cur.reset < now) { hits.set(key, { n: 1, reset: now + 60000 }); return false; }
  return ++cur.n > limit;
}
// 后台鉴权必须在 middleware 拦截：只在 layout redirect 时，Next 流式渲染已把 children
// 数据写入 RSC payload，未登录 curl 可从 HTML 源码读到后台数据（QA P0）。
async function authRole(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get("pm_auth")?.value;
  const secret = process.env.AUTH_SECRET || (process.env.NODE_ENV === "production" ? "" : "dev-secret");
  if (!token || !secret) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
    const expected = Buffer.from(mac).toString("base64url");
    if (expected.length !== sig.length) return null;
    let diff = 0; for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    if (diff !== 0) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return typeof data.role === "string" ? data.role : null;
  } catch { return null; }
}
// Meta 抓取器（WhatsApp 开通网站校验/分享调试用 facebookexternalhit 抓首页）：
// 显式放行——不限流、不进维护页，并打标给 layout 豁免维护重定向
// 登录跳转不能用绝对 URL：nginx 反代未透传 Host 时 req.nextUrl.host 是
// localhost:3000，且 Next 会把 Location 改写成请求 Host，用户被带到 localhost
// 无法登录。改用相对路径 HTML 跳转（meta refresh + JS），浏览器按当前域名解析，
// 与反代 Host 配置无关。
function relativeRedirect(_req: NextRequest, path: string) {
  const safe = path.replace(/"/g, "%22");
  return new NextResponse(
    `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${safe}"></head>` +
    `<body><script>location.replace(${JSON.stringify(safe)})</script>` +
    `<a href="${safe}">Continuar / 继续</a></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
const META_CRAWLER = /facebookexternalhit|Facebot|meta-externalagent|meta-externalfetcher|facebookcatalog/i;
export async function middleware(req: NextRequest) {
  const isMetaCrawler = META_CRAWLER.test(req.headers.get("user-agent") || "");
  // CSRF 防护：带 cookie 的写请求必须同源（支付 webhook 除外，它走签名校验）
  if (req.method !== "GET" && req.method !== "HEAD" && req.nextUrl.pathname.startsWith("/api/")
      && !req.nextUrl.pathname.startsWith("/api/payments/webhook") && !req.nextUrl.pathname.startsWith("/api/whatsapp/webhook") && req.cookies.get("pm_auth")) {
    const origin = req.headers.get("origin");
    // 反代后 Host 可能是 localhost:3000，优先 X-Forwarded-Host；再不行认主站域名
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    let ok = false;
    try { const oh = origin ? new URL(origin).host : "";
      ok = !!oh && (oh === host || ["peiruman.com.br","www.peiruman.com.br"].includes(oh)); } catch {}
    if (!ok) return NextResponse.json({ error: "Origem inválida / 请求来源校验失败" }, { status: 403 });
  }
  if (!isMetaCrawler && rateLimited(req)) return NextResponse.json({ error: "Muitas requisições, aguarde / 请求太频繁，请稍后再试" }, { status: 429 });
  const url = req.nextUrl.clone();
  if (url.pathname === "/admin" || url.pathname.startsWith("/admin/") || url.pathname === "/agent" || url.pathname.startsWith("/agent/")) {
    const role = await authRole(req);
    const need = url.pathname.startsWith("/admin") ? "admin" : "agent";
    if (!role) return relativeRedirect(req, need === "agent"
      ? `/conta?tab=login&next=${encodeURIComponent(url.pathname)}` : `/conta?next=${encodeURIComponent(url.pathname)}`);
    if (role !== need && !(need === "agent" && role === "admin")) {
      // 已登录顾客进代理后台：去升级代理入口并带 next，升级/登录后回原路径
      if (need === "agent" && role === "customer")
        return relativeRedirect(req, `/conta?tab=register&role=agent&next=${encodeURIComponent(url.pathname)}`);
      return relativeRedirect(req, role === "admin" ? "/admin" : role === "agent" ? "/agent" : "/");
    }
  }
  const pass = () => {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-pathname", url.pathname);
    if (isMetaCrawler) requestHeaders.set("x-meta-crawler", "1");
    const r = NextResponse.next({ request: { headers: requestHeaders } });
    r.headers.set("x-pathname", url.pathname);
    return r;
  };
  const simulated = url.searchParams.get("domain");
  if (simulated && url.pathname === "/") {
    url.pathname = `/dominio/${encodeURIComponent(simulated.toLowerCase())}`;
    url.searchParams.delete("domain");
    return NextResponse.rewrite(url);
  }
  if (url.pathname !== "/") return pass();
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(":")[0].toLowerCase();
  const configuredMain = (process.env.MAIN_HOSTS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  let siteHost = "";
  try { siteHost = new URL(process.env.NEXT_PUBLIC_SITE_URL || "").hostname.toLowerCase(); } catch {}
  const mainHosts = new Set(["localhost", "127.0.0.1", "189.12.98.232", "peiruman.com.br", "www.peiruman.com.br", ...configuredMain, ...(siteHost ? [siteHost, siteHost.replace(/^www\./, ""), `www.${siteHost.replace(/^www\./, "")}`] : [])]);
  if (!host || mainHosts.has(host) || host.endsWith(".vercel.app")) return pass();
  // 三级域名绑自有域名后 301（查内部接口，失败则正常渲染）
  try {
    const r = await fetch(`${url.origin}/api/domain/resolve?host=${encodeURIComponent(host)}`);
    const d = await r.json();
    if (d.redirect && /^https:\/\//.test(d.redirect) && !/localhost|127\.0\.0\.1/.test(d.redirect))
      return NextResponse.redirect(d.redirect, 301);
  } catch {}
  url.pathname = `/dominio/${encodeURIComponent(host)}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.png|logo.png|logo-white.png|logo-mark.png|images/|uploads/).*)"] };

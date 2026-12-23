import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { db } from "./db";
import { plainSensitive, SENSITIVE_CONTEXTS } from "./fieldCrypto";

// AUTH_SECRET 守卫（生产）：缺失/占位词/过短(<16)拒绝启动；16-31 位只警告不锁站
// （线上若是短密钥先警告、尽快换 32+ 位随机串，换密钥会使已登录会话失效需重新登录）。
function resolveSecret(): string {
  const s = process.env.AUTH_SECRET || "";
  if (process.env.NODE_ENV !== "production") return s || "dev-secret";
  if (!s) throw new Error("AUTH_SECRET obrigatório em produção / 生产环境必须配置 AUTH_SECRET");
  if (/^(dev-secret|change[-_ ]?me.*|your[-_ ]?secret.*|placeholder.*|example.*|secret123.*)$/i.test(s.trim()))
    throw new Error("AUTH_SECRET parece placeholder / AUTH_SECRET 是占位值，请换随机长字符串（如 openssl rand -hex 32）");
  if (s.length < 16)
    throw new Error("AUTH_SECRET muito curto / AUTH_SECRET 过短(<16位)，请换 32+ 位随机字符串");
  if (s.length < 32)
    console.warn("[auth] 警告：AUTH_SECRET 只有 " + s.length + " 位，建议尽快换成 32+ 位随机字符串（更换后所有用户需重新登录）");
  return s;
}
const SECRET = resolveSecret();
export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
export function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64).toString("hex");
  const a=Buffer.from(hash), b2=Buffer.from(test); return a.length===b2.length && crypto.timingSafeEqual(a,b2);
}
function sign(payload: string) {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}
export function createToken(userId: string, role: string, tokenVersion = 0) {
  const payload = Buffer.from(JSON.stringify({ userId, role, tv: tokenVersion, exp: Date.now() + 7 * 864e5 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
function isHttpsRequest() {
  // Secure cookie 只在 HTTPS 下启用：生产先用 http://IP 访问时若强制 Secure，
  // 浏览器会丢弃 cookie，登录后刷新回登录页。优先看反代传的实际协议，
  // 没有该头时退回 NEXT_PUBLIC_SITE_URL 的协议。
  try {
    const proto = headers().get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (proto) return proto === "https";
  } catch {}
  return (process.env.NEXT_PUBLIC_SITE_URL || "").toLowerCase().startsWith("https://");
}
export function setAuthCookie(token: string) {
  cookies().set("pm_auth", token, { httpOnly: true, path: "/", maxAge: 7 * 86400, sameSite: "lax", secure: isHttpsRequest() });
}
// 退出登录清 cookie：与 setAuthCookie 用完全相同的 path/sameSite/secure 属性覆盖删除，
// 避免仅 cookies().delete 在 HTTPS 反代下属性不一致时浏览器不认、点了退出还保持登录。
export function clearAuthCookie() {
  cookies().set("pm_auth", "", { httpOnly: true, path: "/", maxAge: 0, expires: new Date(0), sameSite: "lax", secure: isHttpsRequest() });
}
export async function getCurrentUser() {
  const token = cookies().get("pm_auth")?.value;
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || sign(payload).length !== sig.length || !crypto.timingSafeEqual(Buffer.from(sign(payload)), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (data.exp < Date.now()) return null;
    const user = await db.user.findUnique({ where: { id: data.userId }, include: { agentProfile: true } });
    if (!user || (user as any).disabledAt || (data.tv || 0) !== user.tokenVersion) return null; // 改密/停权/禁用后旧 token 失效
    // A2：证件/Pix 在会话层统一解密（兼容明文旧值），页面/API 读点拿到明文；
    // 盲索引列剥离，绝不下发客户端。写点仍须 sensitivePair 双写，不得把此处明文直接落库。
    (user as any).document = plainSensitive((user as any).document, SENSITIVE_CONTEXTS.userDocument) || null;
    delete (user as any).documentBlindIndex;
    if (user.agentProfile) {
      const ap: any = user.agentProfile;
      ap.document = plainSensitive(ap.document, SENSITIVE_CONTEXTS.agentDocument) || null;
      ap.pixKey = plainSensitive(ap.pixKey, SENSITIVE_CONTEXTS.agentPixKey) || null;
      ap.pendingPixKey = plainSensitive(ap.pendingPixKey, SENSITIVE_CONTEXTS.agentPixKey) || null;
      delete ap.documentBlindIndex; delete ap.pixKeyBlindIndex; delete ap.pendingPixKeyBlindIndex;
    }
    // 管理员预览代理后台：仅 /agent 页面请求时借用演示/首个已审核代理资料渲染界面。
    // role 仍是 admin，/api/agent 等写接口按 role 拦截，预览只读、不会改代理数据；
    // 真实代理仍用自己的代理账号登录后进入 /agent。
    if (user.role === "admin" && !user.agentProfile) {
      let pathname = "";
      try { pathname = headers().get("x-pathname") || ""; } catch {}
      if (pathname === "/agent" || pathname.startsWith("/agent/")) {
        const preview = await db.agentProfile.findUnique({ where: { slug: "demo" } })
          || await db.agentProfile.findFirst({ where: { status: "approved", identityStatus: "approved" }, orderBy: { createdAt: "asc" } })
          || await db.agentProfile.findFirst({ orderBy: { createdAt: "asc" } });
        if (preview) {
          const ap: any = preview;
          ap.document = plainSensitive(ap.document, SENSITIVE_CONTEXTS.agentDocument) || null;
          ap.pixKey = plainSensitive(ap.pixKey, SENSITIVE_CONTEXTS.agentPixKey) || null;
          ap.pendingPixKey = plainSensitive(ap.pendingPixKey, SENSITIVE_CONTEXTS.agentPixKey) || null;
          delete ap.documentBlindIndex; delete ap.pixKeyBlindIndex; delete ap.pendingPixKeyBlindIndex;
          (user as any).agentProfile = preview;
        }
      }
    }
    return user;
  } catch { return null; }
}

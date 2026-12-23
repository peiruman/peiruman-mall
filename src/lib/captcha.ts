// 自建人机验证：签名算术验证码（无第三方依赖、无需密钥配置）
// token = base64url(exp.answerHash.nonce) + "." + HMAC；10 分钟有效，答错/过期必须刷新重答
import crypto from "crypto";
const secret = () => process.env.AUTH_SECRET || (process.env.NODE_ENV === "production" ? "" : "dev-secret");
const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("base64url");

export function createCaptcha() {
  const a = 2 + crypto.randomInt(8); // 2-9
  const b = 2 + crypto.randomInt(8);
  const minus = crypto.randomInt(2) === 1 && a > b;
  const answer = minus ? a - b : a + b;
  const exp = Date.now() + 10 * 60000;
  const nonce = crypto.randomBytes(6).toString("base64url");
  const payload = Buffer.from(`${exp}.${crypto.createHash("sha256").update(`${answer}:${nonce}:${secret()}`).digest("hex").slice(0, 24)}.${nonce}`).toString("base64url");
  return { question: minus ? `${a} - ${b} = ?` : `${a} + ${b} = ?`, token: `${payload}.${sign(payload)}` };
}

export function verifyCaptcha(token: unknown, answer: unknown): boolean {
  if (!secret()) return false;
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return false;
  const expected = sign(payload);
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return false;
  try {
    const [exp, hash, nonce] = Buffer.from(payload, "base64url").toString().split(".");
    if (!exp || Number(exp) < Date.now()) return false;
    const given = String(answer ?? "").trim();
    if (!/^\d{1,3}$/.test(given)) return false;
    return crypto.createHash("sha256").update(`${Number(given)}:${nonce}:${secret()}`).digest("hex").slice(0, 24) === hash;
  } catch { return false; }
}

// 蜜罐 + 填表时长：机器人常瞬间提交或填隐藏字段
export function botSignals(b: any): string | null {
  if (b?.website || b?.company_url) return "honeypot";
  const started = Number(b?.formStartedAt || 0);
  if (started && Date.now() - started < 2000) return "too_fast";
  return null;
}
export const DISPOSABLE_EMAIL_DOMAINS = ["mailinator.com", "tempmail.com", "temp-mail.org", "10minutemail.com", "guerrillamail.com", "yopmail.com", "throwaway.email", "fakeinbox.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc"];
export const isDisposableEmail = (email: string) => DISPOSABLE_EMAIL_DOMAINS.includes(String(email).split("@")[1]?.toLowerCase() || "");
export function validateBrPhone(value: unknown): { ok: boolean; digits: string } {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  const ok = (digits.length === 10 || digits.length === 11) && Number(digits.slice(0, 2)) >= 11 && (digits.length === 10 || digits[2] === "9");
  return { ok, digits };
}

// 管理员 TOTP 双重验证（RFC 6238，SHA1 / 6 位 / 30 秒，可选启用、默认关闭）。
// 无新依赖：base32 编解码、HOTP/TOTP、AES-256-GCM 加密均用 Node crypto 自实现。
// 存储：SiteSetting key=`totp:{userId}`，value JSON {enabled, secretEnc, recoveryHashes[], createdAt}，
// 不改 DB 结构。secretEnc 为 AES-256-GCM 密文，密钥由 AUTH_SECRET 经 scrypt 派生；
// 恢复码只存 SHA256 哈希、明文仅绑定时显示一次，用过即作废。
// 锁死恢复：服务器上删除该 SiteSetting 记录即可关闭（见交付报告的 SQL/命令）。
import crypto from "crypto";
import { db } from "./db";

const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  (process.env.NODE_ENV === "production"
    ? (() => { throw new Error("AUTH_SECRET obrigatório em produção / 生产环境必须配置 AUTH_SECRET"); })()
    : "dev-secret");

// ---------- base32（RFC 4648，无填充输出；解码容忍空格/连字符/小写/填充） ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = String(s || "").toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("invalid base32");
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

// ---------- TOTP（RFC 4226 HOTP + RFC 6238 时间步） ----------
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20)); // 160 位，32 字符
}
function hotp(secretB32: string, counter: number): string {
  const key = base32Decode(secretB32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(code % 1_000_000).padStart(6, "0");
}
export function totpCode(secretB32: string, atMs = Date.now()): string {
  return hotp(secretB32, Math.floor(atMs / 30_000));
}
// 窗口 ±1 步（容忍手机/服务器时钟偏差），恒定时间比较
export function verifyTotp(secretB32: string, input: unknown, atMs = Date.now()): boolean {
  const code = String(input || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(atMs / 30_000);
  let ok = false;
  for (const drift of [-1, 0, 1]) {
    const expected = Buffer.from(hotp(secretB32, counter + drift));
    const given = Buffer.from(code);
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}
export function otpauthUri(secretB32: string, account: string): string {
  const label = encodeURIComponent(`PEIRUMAN:${account}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=PEIRUMAN&algorithm=SHA1&digits=6&period=30`;
}

// ---------- secret 加密存储（AES-256-GCM，密钥 scrypt(AUTH_SECRET) 派生） ----------
let cachedKey: Buffer | null = null;
function encKey(): Buffer {
  if (!cachedKey) cachedKey = crypto.scryptSync(AUTH_SECRET, "peiruman-totp-v1", 32);
  return cachedKey;
}
export function encryptSecret(secretB32: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const ct = Buffer.concat([cipher.update(secretB32, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}
export function decryptSecret(secretEnc: string): string | null {
  try {
    const [ver, iv, tag, ct] = String(secretEnc || "").split(".");
    if (ver !== "v1" || !iv || !tag || !ct) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch { return null; }
}

// ---------- 恢复码：8 个，XXXX-XXXX，明文只显示一次，存 SHA256 哈希 ----------
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混淆的 I/O/0/1
export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  while (codes.length < count) {
    const bytes = crypto.randomBytes(8);
    const raw = Array.from(bytes, b => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join("");
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}
export function normalizeRecoveryCode(input: unknown): string {
  return String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export function hashRecoveryCode(userId: string, input: unknown): string {
  return crypto.createHash("sha256").update(`peiruman-totp-recovery:${userId}:${normalizeRecoveryCode(input)}`).digest("hex");
}

// ---------- 记录读写（SiteSetting totp:{userId}） ----------
export type TotpRecord = { enabled: boolean; secretEnc: string; recoveryHashes: string[]; createdAt: string };
export const totpKey = (userId: string) => `totp:${userId}`;

export async function loadTotpRecord(userId: string): Promise<TotpRecord | null> {
  const row = await db.siteSetting.findUnique({ where: { key: totpKey(userId) } }).catch(() => null);
  if (!row?.value) return null;
  try {
    const r = JSON.parse(row.value);
    if (!r || typeof r.secretEnc !== "string") return null;
    return {
      enabled: !!r.enabled,
      secretEnc: r.secretEnc,
      recoveryHashes: Array.isArray(r.recoveryHashes) ? r.recoveryHashes.filter((h: any) => typeof h === "string") : [],
      createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
    };
  } catch { return null; }
}
export async function saveTotpRecord(userId: string, record: TotpRecord): Promise<void> {
  const value = JSON.stringify(record);
  await db.siteSetting.upsert({ where: { key: totpKey(userId) }, update: { value }, create: { key: totpKey(userId), value } });
}
export async function deleteTotpRecord(userId: string): Promise<void> {
  await db.siteSetting.deleteMany({ where: { key: totpKey(userId) } });
}

// 校验 6 位验证码或恢复码；恢复码命中即作废（从哈希列表移除并回写）。
// 返回 "totp" | "recovery" | null。注意：解密失败（AUTH_SECRET 换过）返回 null，
// 此时只能用恢复码登录，或服务器删 totp 键恢复——切勿更换 AUTH_SECRET。
export async function verifyTotpOrRecovery(userId: string, record: TotpRecord, input: unknown): Promise<"totp" | "recovery" | null> {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (/^\d{6}$/.test(raw.replace(/\s/g, ""))) {
    const secret = decryptSecret(record.secretEnc);
    return secret && verifyTotp(secret, raw) ? "totp" : null;
  }
  const hash = Buffer.from(hashRecoveryCode(userId, raw));
  const idx = record.recoveryHashes.findIndex(h => {
    const stored = Buffer.from(h);
    return stored.length === hash.length && crypto.timingSafeEqual(stored, hash);
  });
  if (idx < 0) return null;
  record.recoveryHashes.splice(idx, 1);
  await saveTotpRecord(userId, record).catch(() => {});
  return "recovery";
}

// 登录校验段（login route 调用）：未启用（含无记录）直接放行，流程不变；
// 已启用且未带验证码 -> "need"（不计失败、不发 cookie）；带了但错误 -> "bad"（计失败锁定）。
export async function checkLoginTotp(userId: string, input: unknown): Promise<"ok" | "need" | "bad"> {
  const record = await loadTotpRecord(userId);
  if (!record?.enabled) return "ok";
  if (!String(input || "").trim()) return "need";
  return (await verifyTotpOrRecovery(userId, record, input)) ? "ok" : "bad";
}

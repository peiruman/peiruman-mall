// 字段级加密（AES-256-GCM）：SiteSetting 密钥类值、证件图片 data URL 落库前加密。
// 密钥来源：优先 FIELD_ENCRYPTION_KEY（64 位 hex / base64 的 32 字节，或任意长口令经 scrypt 派生），
// 未配置时由 AUTH_SECRET 派生（与 TOTP 不同盐，互不影响）。
// ⚠️ 更换 FIELD_ENCRYPTION_KEY / AUTH_SECRET 会使已加密字段无法解密：换密钥前必须先用旧密钥
// 解密回明文（或迁移脚本重加密），切勿直接改 .env。
// 密文格式：enc:v1:<iv>.<tag>.<ciphertext>（base64url）；AAD 绑定上下文（如 setting 键名、
// identity:<agentId>:<字段>），防止密文被搬到别的字段/账号冒用。
// 明文旧值兼容：decryptField 对非 enc: 前缀的值原样返回，存量明文在迁移脚本加密前仍可读。
//
// A2 扩展（CPF/CNPJ + Pix 键）：原列存 AES-GCM 密文，另加盲索引列（HMAC-SHA256）
// 做等值查询/查重（一证一号、找回密码、Pix 核对），不暴露明文、不可逆推。
// 双写口径：所有写点用 sensitivePair() 同时写 {原列:密文, *BlindIndex:盲索引}；
// 读点用 plainSensitive() 解密（明文旧值原样返回，迁移前后都可读）；
// 等值查询用 sensitiveWhere()（盲索引 OR 明文旧值，迁移期双兼容）。
// 密钥轮换：prisma/rotate-field-keys.js（旧密钥解密→新密钥重加密+重算盲索引）。
import crypto from "crypto";

const PREFIX = "enc:v1:";
let cachedKey: Buffer | null = null;

// 由原始密钥材料派生 32 字节字段密钥（64hex/base64-32 直用，其余 scrypt 派生）。
// 轮换脚本/函数传旧/新原始材料时走同一派生，保证与运行时口径一致。
export function deriveFieldKey(rawMaterial: string): Buffer {
  const raw = String(rawMaterial || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, ""))
    return b64;
  return crypto.scryptSync(raw, "peiruman-field-v1", 32);
}

function fieldKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = (process.env.FIELD_ENCRYPTION_KEY || "").trim();
  if (raw) { cachedKey = deriveFieldKey(raw); return cachedKey; }
  const secret = process.env.AUTH_SECRET || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production")
      throw new Error("FIELD_ENCRYPTION_KEY/AUTH_SECRET obrigatório em produção / 生产环境必须配置 FIELD_ENCRYPTION_KEY 或 AUTH_SECRET 才能加密敏感字段");
    cachedKey = crypto.scryptSync("dev-secret", "peiruman-field-v1", 32);
    return cachedKey;
  }
  cachedKey = crypto.scryptSync(secret, "peiruman-field-v1", 32);
  return cachedKey;
}

export function isEncryptedField(v: unknown): boolean {
  return typeof v === "string" && v.startsWith(PREFIX);
}

// 加密单个字段；空值原样返回（空密钥不加密，__SET__ 占位逻辑不受影响）；已加密不重复加密。
export function encryptFieldWithKey(plaintext: string, aad: string, key: Buffer): string {
  const s = String(plaintext ?? "");
  if (!s || isEncryptedField(s)) return s;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(s, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}

export function encryptField(plaintext: string, aad: string): string {
  return encryptFieldWithKey(plaintext, aad, fieldKey());
}

// 解密：明文旧值原样返回（兼容迁移前存量）；密文解密失败返回 null（密钥换过/数据损坏），
// 调用方必须按「未配置/不可用」处理，绝不能把密文当明文使用。
export function decryptFieldWithKey(value: string | null | undefined, aad: string, key: Buffer): string | null {
  const s = String(value ?? "");
  if (!s) return s;
  if (!isEncryptedField(s)) return s;
  try {
    const [iv, tag, ct] = s.slice(PREFIX.length).split(".");
    if (!iv || !tag || !ct) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// SiteSetting 密钥类键判定（与 db.ts SECRET_SETTING_KEYS 同口径，但 totp: 除外——
// TOTP 记录内层 secretEnc 已单独加密，整值再加密会破坏 loadTotpRecord 直读）。
export function isSecretSettingKey(key: string): boolean {
  if (key.startsWith("totp:")) return false;
  return /token|secret|password|apikey|api_key|accesskey/i.test(key);
}

export function encryptSettingValue(key: string, value: string): string {
  return isSecretSettingKey(key) ? encryptField(value, `setting:${key}`) : value;
}

// 解密失败（密钥变更）时返回空串并告警（只记键名不记值）：按未配置处理，
// 支付/邮件等会明确报未配置，而不是拿密文去调第三方接口。
export function decryptSettingValue(key: string, value: string): string {
  if (!isSecretSettingKey(key)) return value;
  const plain = decryptField(value, `setting:${key}`);
  if (plain === null) {
    console.error(`[fieldCrypto] 设置 ${key} 解密失败（FIELD_ENCRYPTION_KEY/AUTH_SECRET 可能已更换），按未配置处理`);
    return "";
  }
  return plain;
}

export function decryptField(value: string | null | undefined, aad: string): string | null {
  return decryptFieldWithKey(value, aad, fieldKey());
}

// ---------- A2：CPF/CNPJ + Pix 键 盲索引 + 密文双写 ----------
// 上下文（AAD + 盲索引域分离，密文/盲索引不能跨字段搬用）：
export const SENSITIVE_CONTEXTS = {
  userDocument: "user:document",
  agentDocument: "agent:document",
  agentPixKey: "agent:pixKey",
  orderDocument: "order:document",
  withdrawalPixKey: "withdrawal:pixKey",
  customerWithdrawalPixKey: "customerWithdrawal:pixKey",
  customerWithdrawalDocument: "customerWithdrawal:document",
} as const;

// 归一化：证件只留数字；Pix 邮箱小写、纯数字/电话类去格式、随机键小写。
// 盲索引与查重都以归一化值为准（"529.982.247-25" 与 "52998224725" 同一盲索引）。
export function normalizeSensitive(value: string | null | undefined, context: string): string {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (context.endsWith(":document")) return s.replace(/\D/g, "");
  if (s.includes("@")) return s.toLowerCase();
  if (/^[+\d][\d\s()./-]*$/.test(s)) {
    const digits = s.replace(/\D/g, "");
    // CPF/CNPJ 型 Pix 与证件同口径（11/14 位纯数字）；电话补 +55 与钱包提现口径一致
    if (digits.length === 11 || digits.length === 14) return digits;
    if (digits.length >= 10 && digits.length <= 13) return digits.length <= 11 ? `+55${digits}` : `+${digits}`;
    return digits;
  }
  return s.toLowerCase();
}

export function blindIndexWithKey(value: string | null | undefined, context: string, key: Buffer): string | null {
  const normalized = normalizeSensitive(value, context);
  if (!normalized) return null;
  const blindKey = crypto.createHmac("sha256", key).update("peiruman-blind-v1").digest();
  return crypto.createHmac("sha256", blindKey).update(`${context}:${normalized}`).digest("hex");
}

/** 盲索引（HMAC-SHA256 hex）：等值查询/查重用，不可逆、不同上下文不同值。空值返回 null。 */
export function blindIndex(value: string | null | undefined, context: string): string | null {
  return blindIndexWithKey(value, context, fieldKey());
}

/** 双写对：{ cipher 原列密文, blindIndex 盲索引列 }；空值双 null。已是密文时不重复加密（盲索引无法由密文算，返回 null 盲索引，调用方保留原盲索引）。 */
export function sensitivePair(value: string | null | undefined, context: string):
  { cipher: string | null; blindIndex: string | null } {
  const s = String(value ?? "").trim();
  if (!s) return { cipher: null, blindIndex: null };
  if (isEncryptedField(s)) return { cipher: s, blindIndex: null };
  const normalized = normalizeSensitive(s, context);
  return { cipher: encryptField(normalized, context), blindIndex: blindIndex(normalized, context) };
}

/** 读点兼容：密文解密、明文旧值原样、解密失败返回 ""（绝不把密文当明文下发/使用）。 */
export function plainSensitive(value: string | null | undefined, context: string): string {
  const s = String(value ?? "");
  if (!s) return "";
  const plain = decryptField(s, context);
  return plain === null ? "" : plain;
}

/** 等值查询 where 片段：盲索引命中（已迁移）OR 明文旧值命中（未迁移），迁移期双兼容。
 *  用法：db.user.findFirst({ where: sensitiveWhere("document", "documentBlindIndex", digits, ctx) }) */
export function sensitiveWhere(field: string, blindField: string, value: string, context: string): any {
  const normalized = normalizeSensitive(value, context);
  return { OR: [{ [blindField]: blindIndex(normalized, context) }, { [field]: normalized }] };
}

/** 密钥轮换单字段：旧密钥解密 -> 新密钥重加密；明文旧值直接用新密钥加密；解密失败抛错（防静默丢数据）。 */
export function rotateEncryptedField(value: string | null | undefined, aad: string, oldKey: Buffer, newKey: Buffer): string | null {
  const s = String(value ?? "");
  if (!s) return value ?? null;
  const plain = decryptFieldWithKey(s, aad, oldKey);
  if (plain === null) throw new Error(`字段解密失败（旧密钥不对或数据损坏）: ${aad}`);
  return encryptFieldWithKey(plain, aad, newKey);
}

// 字段级加密（AES-256-GCM）：SiteSetting 密钥类值、证件图片 data URL 落库前加密。
// 密钥来源：优先 FIELD_ENCRYPTION_KEY（64 位 hex / base64 的 32 字节，或任意长口令经 scrypt 派生），
// 未配置时由 AUTH_SECRET 派生（与 TOTP 不同盐，互不影响）。
// ⚠️ 更换 FIELD_ENCRYPTION_KEY / AUTH_SECRET 会使已加密字段无法解密：换密钥前必须先用旧密钥
// 解密回明文（或迁移脚本重加密），切勿直接改 .env。
// 密文格式：enc:v1:<iv>.<tag>.<ciphertext>（base64url）；AAD 绑定上下文（如 setting 键名、
// identity:<agentId>:<字段>），防止密文被搬到别的字段/账号冒用。
// 明文旧值兼容：decryptField 对非 enc: 前缀的值原样返回，存量明文在迁移脚本加密前仍可读。
import crypto from "crypto";

const PREFIX = "enc:v1:";
let cachedKey: Buffer | null = null;

function fieldKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = (process.env.FIELD_ENCRYPTION_KEY || "").trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) cachedKey = Buffer.from(raw, "hex");
    else {
      const b64 = Buffer.from(raw, "base64");
      cachedKey = b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")
        ? b64
        : crypto.scryptSync(raw, "peiruman-field-v1", 32);
    }
    return cachedKey;
  }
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
export function encryptField(plaintext: string, aad: string): string {
  const s = String(plaintext ?? "");
  if (!s || isEncryptedField(s)) return s;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", fieldKey(), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(s, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}

// 解密：明文旧值原样返回（兼容迁移前存量）；密文解密失败返回 null（密钥换过/数据损坏），
// 调用方必须按「未配置/不可用」处理，绝不能把密文当明文使用。
export function decryptField(value: string | null | undefined, aad: string): string | null {
  const s = String(value ?? "");
  if (!s) return s;
  if (!isEncryptedField(s)) return s;
  try {
    const [iv, tag, ct] = s.slice(PREFIX.length).split(".");
    if (!iv || !tag || !ct) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", fieldKey(), Buffer.from(iv, "base64url"));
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

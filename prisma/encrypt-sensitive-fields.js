// 幂等迁移：敏感字段 AES-256-GCM 加密存量（R-A09）+ 邮件发件箱令牌清理（R-A10）。
// 用法（部署新代码后、重启前跑一次；可重复跑，已加密的自动跳过）：
//   node prisma/encrypt-sensitive-fields.js
// 加密范围：
//  1) SiteSetting 密钥类键（token/secret/password/apikey/api_key/accesskey；totp: 除外，
//     其内层 secretEnc 已单独加密）——读路径 getSettings 透明解密，明文旧值兼容。
//  2) IdentityDocument 证件/自拍图片字段（imageData/backData/cartaoCnpjData/
//     contratoSocialData/selfieData）——审核查看/人脸比对时透明解密。
// 清理范围：EmailOutbox 存量 bodyHtml/bodyText/demoLink 一律清空（可能含重置/验证令牌）。
// 密钥：FIELD_ENCRYPTION_KEY 优先，否则 AUTH_SECRET 派生（与 src/lib/fieldCrypto.ts 完全一致）。
// ⚠️ 跑完后不要再更换 FIELD_ENCRYPTION_KEY/AUTH_SECRET，否则已加密字段无法解密。
// 未加密（方案见交付报告）：User/AgentProfile/Order 的 CPF/CNPJ 与各 Pix 键——
// 涉及唯一约束与等值查询（找回密码、查重、打款核对），需盲索引列改造后另行迁移。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

// .env 兜底读取（只取需要的键，不打印任何值）
for (const key of ["FIELD_ENCRYPTION_KEY", "AUTH_SECRET", "DATABASE_URL"]) {
  if (process.env[key]) continue;
  try {
    const envText = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const m = envText.match(new RegExp(`^${key}=(.*)$`, "m"));
    if (m) process.env[key] = m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
}

function fieldKey() {
  const raw = (process.env.FIELD_ENCRYPTION_KEY || "").trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    const b64 = Buffer.from(raw, "base64");
    if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
    return crypto.scryptSync(raw, "peiruman-field-v1", 32);
  }
  const secret = process.env.AUTH_SECRET || "";
  if (!secret) throw new Error("缺少 FIELD_ENCRYPTION_KEY/AUTH_SECRET，拒绝用弱密钥加密存量数据");
  return crypto.scryptSync(secret, "peiruman-field-v1", 32);
}
const KEY = fieldKey();
const PREFIX = "enc:v1:";
const isEncrypted = (v) => typeof v === "string" && v.startsWith(PREFIX);
function encryptField(plaintext, aad) {
  const s = String(plaintext ?? "");
  if (!s || isEncrypted(s)) return s;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(s, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}
function decryptField(value, aad) {
  const s = String(value ?? "");
  if (!s || !isEncrypted(s)) return s;
  const [iv, tag, ct] = s.slice(PREFIX.length).split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}
// 加密前自检：往返一致才写库
function encryptChecked(plaintext, aad) {
  const enc = encryptField(plaintext, aad);
  if (decryptField(enc, aad) !== String(plaintext)) throw new Error(`加密自检失败：${aad}`);
  return enc;
}

const db = new PrismaClient();
(async () => {
  // 1) SiteSetting 密钥类值
  const settings = await db.siteSetting.findMany({ select: { key: true, value: true } });
  let settingsEncrypted = 0, settingsSkipped = 0;
  for (const row of settings) {
    if (row.key.startsWith("totp:")) continue;
    if (!/token|secret|password|apikey|api_key|accesskey/i.test(row.key)) continue;
    if (!row.value || isEncrypted(row.value)) { settingsSkipped++; continue; }
    await db.siteSetting.updateMany({
      where: { key: row.key },
      data: { value: encryptChecked(row.value, `setting:${row.key}`) },
    });
    settingsEncrypted++;
    console.log(`已加密设置：${row.key}（值不打印）`);
  }
  console.log(`SiteSetting：新加密 ${settingsEncrypted} 项，跳过（空/已加密）${settingsSkipped} 项`);

  // 2) IdentityDocument 证件图片
  const FIELDS = ["imageData", "backData", "cartaoCnpjData", "contratoSocialData", "selfieData"];
  const docs = await db.identityDocument.findMany({ select: { id: true, agentId: true, imageData: true, backData: true, cartaoCnpjData: true, contratoSocialData: true, selfieData: true } });
  let docsEncrypted = 0, fieldsEncrypted = 0;
  for (const doc of docs) {
    const data = {};
    for (const field of FIELDS) {
      const v = doc[field];
      if (v && !isEncrypted(v)) {
        data[field] = encryptChecked(v, `identity:${doc.agentId}:${field}`);
        fieldsEncrypted++;
      }
    }
    if (Object.keys(data).length) {
      await db.identityDocument.updateMany({ where: { id: doc.id }, data });
      docsEncrypted++;
    }
  }
  console.log(`IdentityDocument：${docsEncrypted} 份证件共加密 ${fieldsEncrypted} 个图片字段（总 ${docs.length} 份）`);

  // 3) EmailOutbox 存量正文/链接清理（防重置/验证令牌留在发件箱）
  const scrubbed = await db.emailOutbox.updateMany({
    where: { OR: [{ demoLink: { not: null } }, { bodyHtml: { not: "" } }, { bodyText: { not: "" } }] },
    data: { demoLink: null, bodyHtml: "", bodyText: "" },
  });
  console.log(`EmailOutbox：已清空 ${scrubbed.count} 封存量邮件的正文/demoLink`);
  await db.$disconnect();
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

// A2 密钥轮换：旧密钥解密 -> 新密钥重加密 + 重算盲索引（两阶段：全部验证通过才写库）。
// 用法（先备份数据库，停服或维护窗口执行；轮换后把 .env 改为新密钥再重启）：
//   FIELD_ENCRYPTION_KEY_OLD=<旧> FIELD_ENCRYPTION_KEY_NEW=<新> node prisma/rotate-field-keys.js
//   或 AUTH_SECRET_OLD=<旧> AUTH_SECRET_NEW=<新> node prisma/rotate-field-keys.js
//      （AUTH 轮换同时轮换 TOTP secretEnc；FIELD 轮换不影响 TOTP）
//   node prisma/rotate-field-keys.js --self-test   # 内存自检，不连库
// 范围：User/AgentProfile/Order/Withdrawal/CustomerWithdrawal 的 CPF/Pix 密文+盲索引、
//       SiteSetting 密钥类值、IdentityDocument 证件图片、（AUTH 轮换时）totp: 记录。
// 任一字段旧密钥解密失败即整体中止、不写任何数据（防半轮换丢数据）。
// 注意：AUTH_SECRET 轮换还会使全部登录会话失效（用户需重新登录），属预期。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PREFIX = "enc:v1:";
const isEncrypted = (v) => typeof v === "string" && v.startsWith(PREFIX);
function deriveFieldKey(rawMaterial) {
  const raw = String(rawMaterial || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
  return crypto.scryptSync(raw, "peiruman-field-v1", 32);
}
// 原始材料口径与运行时一致：FIELD_ENCRYPTION_KEY 优先，否则 AUTH_SECRET 经 scrypt 派生
function keyFromEnv(fieldKeyRaw, authSecretRaw) {
  if (fieldKeyRaw) return deriveFieldKey(fieldKeyRaw);
  if (authSecretRaw) return crypto.scryptSync(authSecretRaw, "peiruman-field-v1", 32);
  return null;
}
function encryptWith(plaintext, aad, key) {
  const s = String(plaintext ?? "");
  if (!s || isEncrypted(s)) return s;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(s, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}
function decryptWith(value, aad, key) {
  const s = String(value ?? "");
  if (!s || !isEncrypted(s)) return s;
  try {
    const [iv, tag, ct] = s.slice(PREFIX.length).split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch { return null; }
}
function normalizeSensitive(value, context) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (context.endsWith(":document")) return s.replace(/\D/g, "");
  if (s.includes("@")) return s.toLowerCase();
  if (/^[+\d][\d\s()./-]*$/.test(s)) {
    const digits = s.replace(/\D/g, "");
    if (digits.length === 11 || digits.length === 14) return digits;
    if (digits.length >= 10 && digits.length <= 13) return digits.length <= 11 ? `+55${digits}` : `+${digits}`;
    return digits;
  }
  return s.toLowerCase();
}
function blindWith(value, context, key) {
  const normalized = normalizeSensitive(value, context);
  if (!normalized) return null;
  const blindKey = crypto.createHmac("sha256", key).update("peiruman-blind-v1").digest();
  return crypto.createHmac("sha256", blindKey).update(`${context}:${normalized}`).digest("hex");
}
// TOTP secretEnc：v1.iv.tag.ct，密钥 scrypt(AUTH_SECRET,"peiruman-totp-v1")，无 AAD
function rotateTotpSecret(secretEnc, oldAuth, newAuth) {
  const [ver, iv, tag, ct] = String(secretEnc || "").split(".");
  if (ver !== "v1" || !iv || !tag || !ct) throw new Error("TOTP secretEnc 格式异常");
  const oldKey = crypto.scryptSync(oldAuth, "peiruman-totp-v1", 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", oldKey, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  const plain = Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  const newKey = crypto.scryptSync(newAuth, "peiruman-totp-v1", 32);
  const newIv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", newKey, newIv);
  const newCt = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${newIv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${newCt.toString("base64url")}`;
}

if (process.argv.includes("--self-test")) {
  const oldKey = keyFromEnv("", "old-secret-for-self-test-0123456789");
  const newKey = keyFromEnv("", "new-secret-for-self-test-0123456789");
  const ctx = "user:document";
  const cipherOld = encryptWith("52998224725", ctx, oldKey);
  const plain = decryptWith(cipherOld, ctx, oldKey);
  if (plain !== "52998224725") { console.error("self-test FAIL: 旧密钥解密"); process.exit(1); }
  const cipherNew = encryptWith(plain, ctx, newKey);
  if (decryptWith(cipherNew, ctx, newKey) !== "52998224725") { console.error("self-test FAIL: 新密钥解密"); process.exit(1); }
  if (decryptWith(cipherNew, ctx, oldKey) !== null) { console.error("self-test FAIL: 旧密钥不应能解新密文"); process.exit(1); }
  if (blindWith("529.982.247-25", ctx, newKey) !== blindWith("52998224725", ctx, newKey)) {
    console.error("self-test FAIL: 盲索引归一化"); process.exit(1);
  }
  if (blindWith("52998224725", ctx, oldKey) === blindWith("52998224725", ctx, newKey)) {
    console.error("self-test FAIL: 轮换后盲索引应变化"); process.exit(1);
  }
  console.log("rotate-field-keys self-test OK（旧->新重加密、盲索引重算、旧密钥失效）");
  process.exit(0);
}

for (const key of ["DATABASE_URL"]) {
  if (process.env[key]) continue;
  try {
    const envText = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const m = envText.match(new RegExp(`^${key}=(.*)$`, "m"));
    if (m) process.env[key] = m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
}
const oldKey = keyFromEnv(process.env.FIELD_ENCRYPTION_KEY_OLD, process.env.AUTH_SECRET_OLD);
const newKey = keyFromEnv(process.env.FIELD_ENCRYPTION_KEY_NEW, process.env.AUTH_SECRET_NEW);
if (!oldKey || !newKey) {
  console.error("缺少旧/新密钥：请设置 FIELD_ENCRYPTION_KEY_OLD/NEW 或 AUTH_SECRET_OLD/NEW（值不打印）");
  process.exit(1);
}
const rotateTotp = !!(process.env.AUTH_SECRET_OLD && process.env.AUTH_SECRET_NEW);
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const TABLES = [
  { model: "user", label: "User", fields: [["document", "documentBlindIndex", "user:document"]] },
  { model: "agentProfile", label: "AgentProfile", fields: [
    ["document", "documentBlindIndex", "agent:document"],
    ["pixKey", "pixKeyBlindIndex", "agent:pixKey"],
    ["pendingPixKey", "pendingPixKeyBlindIndex", "agent:pixKey"],
  ] },
  { model: "order", label: "Order", fields: [["document", "documentBlindIndex", "order:document"]] },
  { model: "withdrawal", label: "Withdrawal", fields: [["pixKey", "pixKeyBlindIndex", "withdrawal:pixKey"]] },
  { model: "customerWithdrawal", label: "CustomerWithdrawal", fields: [
    ["pixKey", "pixKeyBlindIndex", "customerWithdrawal:pixKey"],
    ["document", "documentBlindIndex", "customerWithdrawal:document"],
  ] },
];
const IDENTITY_FIELDS = ["imageData", "backData", "cartaoCnpjData", "contratoSocialData", "selfieData"];

(async () => {
  // 第一阶段：全部读出、解密、重加密并验证，只收集更新不写库
  const updates = []; // {model, id, data, label}
  let rotated = 0, plaintextEncrypted = 0;
  const collect = (model, id, data, label) => { if (Object.keys(data).length) updates.push({ model, id, data, label }); };

  for (const table of TABLES) {
    const select = { id: true };
    for (const [field, blindField] of table.fields) { select[field] = true; select[blindField] = true; }
    const rows = await db[table.model].findMany({ select });
    for (const row of rows) {
      const data = {};
      for (const [field, blindField, context] of table.fields) {
        const value = row[field];
        if (!value) continue;
        const plain = decryptWith(value, context, oldKey);
        if (plain === null) throw new Error(`${table.label} ${row.id}.${field} 旧密钥解密失败，整体中止（未写库）`);
        if (!isEncrypted(value)) plaintextEncrypted++;
        const cipher = encryptWith(plain, context, newKey);
        if (decryptWith(cipher, context, newKey) !== plain) throw new Error(`${table.label}.${field} 新密钥自检失败`);
        data[field] = cipher;
        data[blindField] = blindWith(plain, context, newKey);
        rotated++;
      }
      collect(table.model, row.id, data, table.label);
    }
  }
  // SiteSetting 密钥类值（totp: 单独处理）
  const settings = await db.siteSetting.findMany({ select: { key: true, value: true } });
  for (const row of settings) {
    if (row.key.startsWith("totp:")) {
      if (!rotateTotp || !row.value) continue;
      const rec = JSON.parse(row.value);
      if (!rec.secretEnc) continue;
      rec.secretEnc = rotateTotpSecret(rec.secretEnc, process.env.AUTH_SECRET_OLD, process.env.AUTH_SECRET_NEW);
      collect("siteSetting", null, { value: JSON.stringify(rec) }, `totp:${row.key}`);
      updates[updates.length - 1].where = { key: row.key };
      rotated++;
      continue;
    }
    if (!/token|secret|password|apikey|api_key|accesskey/i.test(row.key) || !row.value) continue;
    const plain = decryptWith(row.value, `setting:${row.key}`, oldKey);
    if (plain === null) throw new Error(`SiteSetting ${row.key} 旧密钥解密失败，整体中止（未写库）`);
    const cipher = encryptWith(plain, `setting:${row.key}`, newKey);
    if (decryptWith(cipher, `setting:${row.key}`, newKey) !== plain) throw new Error(`SiteSetting ${row.key} 新密钥自检失败`);
    collect("siteSetting", null, { value: cipher }, `setting:${row.key}`);
    updates[updates.length - 1].where = { key: row.key };
    rotated++;
  }
  // IdentityDocument 证件图片
  const docs = await db.identityDocument.findMany({
    select: { id: true, agentId: true, imageData: true, backData: true, cartaoCnpjData: true, contratoSocialData: true, selfieData: true } });
  for (const doc of docs) {
    const data = {};
    for (const field of IDENTITY_FIELDS) {
      const value = doc[field];
      if (!value) continue;
      const aad = `identity:${doc.agentId}:${field}`;
      const plain = decryptWith(value, aad, oldKey);
      if (plain === null) throw new Error(`IdentityDocument ${doc.id}.${field} 旧密钥解密失败，整体中止（未写库）`);
      data[field] = encryptWith(plain, aad, newKey);
      rotated++;
    }
    collect("identityDocument", doc.id, data, "IdentityDocument");
  }

  console.log(`验证通过：待轮换 ${rotated} 个字段（其中明文旧值 ${plaintextEncrypted} 个将直接加密），共 ${updates.length} 行更新。开始写库…`);
  // 第二阶段：写库
  for (const u of updates) {
    await db[u.model].updateMany({ where: u.where || { id: u.id }, data: u.data });
  }
  await db.$disconnect();
  console.log("密钥轮换完成。现在把 .env 改为新密钥（FIELD_ENCRYPTION_KEY 或 AUTH_SECRET）后重启服务；" +
    (rotateTotp ? "AUTH 轮换后全部会话失效、用户需重新登录，TOTP 已同步轮换。" : "TOTP 未轮换（FIELD 密钥轮换不影响 TOTP）。"));
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

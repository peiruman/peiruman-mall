// A2 幂等迁移：CPF/CNPJ + Pix 键 AES-256-GCM 加密 + HMAC 盲索引双写。
// 用法（先备份；顺序：add-a2-constraints.js -> 本脚本 -> 重启；可重复跑）：
//   node prisma/encrypt-cpf-pix.js [--dry-run]
// 范围：User.document、AgentProfile.document/pixKey/pendingPixKey、Order.document、
//       Withdrawal.pixKey、CustomerWithdrawal.pixKey/document。
// 行为：明文 -> 原列改密文 + *BlindIndex 填盲索引（加密前自检往返一致才写）；
//       已密文缺盲索引 -> 解密补盲索引；已密文+盲索引 -> 跳过（幂等）。
//       User 证件盲索引预查重复：发现一证多号先报错退出、不写任何 User 行，人工处理后重跑。
// 密钥：FIELD_ENCRYPTION_KEY 优先，否则 AUTH_SECRET 派生（与 src/lib/fieldCrypto.ts 一致）。
// ⚠️ 跑完后更换密钥必须走 prisma/rotate-field-keys.js，勿直接改 .env。
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

for (const key of ["FIELD_ENCRYPTION_KEY", "AUTH_SECRET", "DATABASE_URL"]) {
  if (process.env[key]) continue;
  try {
    const envText = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const m = envText.match(new RegExp(`^${key}=(.*)$`, "m"));
    if (m) process.env[key] = m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
}
function deriveFieldKey(rawMaterial) {
  const raw = String(rawMaterial || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) return b64;
  return crypto.scryptSync(raw, "peiruman-field-v1", 32);
}
function fieldKey() {
  const raw = (process.env.FIELD_ENCRYPTION_KEY || "").trim();
  if (raw) return deriveFieldKey(raw);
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
  try {
    const [iv, tag, ct] = s.slice(PREFIX.length).split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch { return null; }
}
// 与 src/lib/fieldCrypto.ts normalizeSensitive/blindIndex 完全一致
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
function blindIndex(value, context) {
  const normalized = normalizeSensitive(value, context);
  if (!normalized) return null;
  const blindKey = crypto.createHmac("sha256", KEY).update("peiruman-blind-v1").digest();
  return crypto.createHmac("sha256", blindKey).update(`${context}:${normalized}`).digest("hex");
}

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

const dryRun = process.argv.includes("--dry-run");
const db = new PrismaClient();
(async () => {
  // 预查：User 证件盲索引重复（一证多号）——唯一索引会拒绝，先报错不写
  const users = await db.user.findMany({ select: { id: true, document: true } });
  const seen = new Map();
  for (const u of users) {
    if (!u.document) continue;
    const plain = decryptField(u.document, "user:document");
    if (plain === null) { console.error(`User ${u.id} 证件解密失败（密钥不对？），中止`); process.exit(1); }
    const blind = blindIndex(plain, "user:document");
    if (blind && seen.has(blind)) {
      console.error(`✗ 发现一证多号：User ${seen.get(blind)} 与 ${u.id} 证件相同，先人工处理再重跑（未写任何数据）`);
      await db.$disconnect(); process.exit(1);
    }
    if (blind) seen.set(blind, u.id);
  }

  for (const table of TABLES) {
    const select = { id: true };
    for (const [field, blindField] of table.fields) { select[field] = true; select[blindField] = true; }
    let rows;
    try { rows = await db[table.model].findMany({ select }); }
    catch (e) {
      console.error(`${table.label}: 读取失败（盲索引列可能未建，先跑 prisma/add-a2-constraints.js）: ${e.message}`);
      await db.$disconnect(); process.exit(1);
    }
    let encrypted = 0, blindFilled = 0, skipped = 0, failed = 0;
    for (const row of rows) {
      const data = {};
      for (const [field, blindField, context] of table.fields) {
        const value = row[field];
        if (!value) { skipped++; continue; }
        if (isEncrypted(value)) {
          if (row[blindField]) { skipped++; continue; }
          const plain = decryptField(value, context);
          if (plain === null) { failed++; console.error(`${table.label} ${row.id}.${field} 解密失败，跳过（密钥不对或数据损坏）`); continue; }
          data[blindField] = blindIndex(plain, context);
          blindFilled++;
        } else {
          const normalized = normalizeSensitive(value, context);
          const cipher = encryptField(normalized, context);
          if (decryptField(cipher, context) !== normalized) throw new Error(`加密自检失败: ${table.label}.${field}`);
          data[field] = cipher;
          data[blindField] = blindIndex(normalized, context);
          encrypted++;
        }
      }
      if (Object.keys(data).length && !dryRun)
        await db[table.model].updateMany({ where: { id: row.id }, data });
    }
    console.log(`${table.label}: 共 ${rows.length} 行，新加密 ${encrypted} 字段，补盲索引 ${blindFilled}，跳过 ${skipped}，失败 ${failed}${dryRun ? "（dry-run 未写库）" : ""}`);
    if (failed) process.exitCode = 1;
  }
  await db.$disconnect();
  console.log(dryRun ? "dry-run 完成，未写库。" : "CPF/Pix 加密迁移完成（幂等，可重跑）。");
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

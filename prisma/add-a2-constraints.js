// A2 幂等迁移：DB 防重复约束 + 盲索引/幂等键列（SQLite 兼容，可重复跑）。
// 用法（部署新代码前备份数据库，顺序：本脚本 -> prisma/encrypt-cpf-pix.js -> 重启）：
//   node prisma/add-a2-constraints.js
// 行为：
//  1) 缺列补列：User/AgentProfile/Order/Withdrawal/CustomerWithdrawal 的 *BlindIndex，
//     Commission/WalletTransaction/AgentWalletTx 的 idempotencyKey。
//  2) 存量幂等键回填：仅对「同组只有一行」的确定性键回填（sale/team 佣金、
//     钱包 checkout/return/withdrawal 流水、代理钱包 freeze/refund 流水），
//     同组多行不猜、不回填，留待人工核对（唯一索引只约束非 NULL，不误伤存量）。
//  3) 建唯一索引前先查重复：Order.paymentId（WHERE NOT NULL AND <>''）、
//     User.documentBlindIndex、三个 idempotencyKey。发现重复时打印组数并跳过该索引、
//     最终退出码 1（先人工处理重复再重跑；其余约束照常建成，不整批回滚）。
//  4) 盲索引普通索引（等值查询加速）。
// 金额 Float->Decimal 评估：Decimal 在 SQLite 不受 Prisma 支持，须先切 PostgreSQL；
// 本阶段以整数分计算（src/lib/money.ts）+ 本脚本唯一约束替代，详见 money.ts 头注。
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

for (const key of ["DATABASE_URL"]) {
  if (process.env[key]) continue;
  try {
    const envText = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8");
    const m = envText.match(new RegExp(`^${key}=(.*)$`, "m"));
    if (m) process.env[key] = m[1].trim().replace(/^["']|["']$/g, "");
  } catch {}
}

const db = new PrismaClient();
const COLUMNS = [
  ["User", "documentBlindIndex"],
  ["AgentProfile", "documentBlindIndex"],
  ["AgentProfile", "pixKeyBlindIndex"],
  ["AgentProfile", "pendingPixKeyBlindIndex"],
  ["Order", "documentBlindIndex"],
  ["Commission", "idempotencyKey"],
  ["WalletTransaction", "idempotencyKey"],
  ["AgentWalletTx", "idempotencyKey"],
  ["Withdrawal", "pixKeyBlindIndex"],
  ["CustomerWithdrawal", "pixKeyBlindIndex"],
  ["CustomerWithdrawal", "documentBlindIndex"],
];
let failures = 0;

async function tableExists(table) {
  const rows = await db.$queryRawUnsafe(
    `SELECT name FROM sqlite_master WHERE type='table' AND name=?`, table);
  return rows.length > 0;
}
async function ensureColumn(table, column) {
  if (!(await tableExists(table))) { console.log(`跳过（表不存在）: ${table}`); return false; }
  const cols = await db.$queryRawUnsafe(`PRAGMA table_info("${table}")`);
  if (cols.some((c) => c.name === column)) { console.log(`已存在列: ${table}.${column}`); return true; }
  await db.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN "${column}" TEXT`);
  console.log(`已添加列: ${table}.${column}`);
  return true;
}
function jsKey(table, r) {
  if (table === "Commission")
    return ["sale", "team"].includes(r.type) ? `${r.type}:${r.orderId}:${r.agentId}` : null;
  if (table === "WalletTransaction")
    return r.ref ? `${r.type}:${r.ref}:${String(r.email || "").toLowerCase()}` : null;
  if (table === "AgentWalletTx")
    return r.ref ? `${r.type}:${r.ref}:${r.agentId}` : null;
  return null;
}
async function ensureUniqueIndex(table, column, indexName, whereClause) {
  if (!(await tableExists(table))) return;
  const dup = await db.$queryRawUnsafe(
    `SELECT "${column}" AS v, COUNT(*) AS n FROM "${table}"
     WHERE ${whereClause} GROUP BY "${column}" HAVING COUNT(*) > 1 LIMIT 20`);
  if (dup.length) {
    failures++;
    console.error(`✗ ${table}.${column} 存在 ${dup.length}+ 组重复值，跳过唯一索引 ${indexName}；` +
      `请先人工核对处理（重复组行数: ${dup.map((d) => Number(d.n)).join(",")}），再重跑本脚本。`);
    return;
  }
  await db.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}" ON "${table}"("${column}") WHERE ${whereClause}`);
  console.log(`唯一索引就绪: ${indexName} ON ${table}(${column}) WHERE ${whereClause}`);
}
async function ensureIndex(table, column, indexName) {
  if (!(await tableExists(table))) return;
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}"("${column}")`);
  console.log(`普通索引就绪: ${indexName}`);
}

(async () => {
  for (const [table, column] of COLUMNS) await ensureColumn(table, column);

  // 存量幂等键回填（JS 口径与运行时写点一致，见 orders/funds/reservations）
  for (const table of ["Commission", "WalletTransaction", "AgentWalletTx"]) {
    if (!(await tableExists(table))) continue;
    const rows = await db.$queryRawUnsafe(`SELECT * FROM "${table}" WHERE idempotencyKey IS NULL`);
    if (!rows.length) { console.log(`${table}: 无待回填幂等键`); continue; }
    const existing = new Set((await db.$queryRawUnsafe(
      `SELECT idempotencyKey AS k FROM "${table}" WHERE idempotencyKey IS NOT NULL`)).map((r) => r.k));
    const groups = new Map();
    for (const r of rows) {
      const key = jsKey(table, r);
      if (key && !existing.has(key)) groups.set(key, [...(groups.get(key) || []), r.id]);
    }
    let filled = 0;
    for (const [key, ids] of groups) {
      if (ids.length !== 1) continue; // 同组多行不猜
      filled += await db.$executeRawUnsafe(
        `UPDATE "${table}" SET idempotencyKey=? WHERE id=? AND idempotencyKey IS NULL`, key, ids[0]);
    }
    console.log(`${table}: 幂等键回填 ${filled} 行，剩余 NULL ${rows.length - filled} 行（同组多行/无确定性键）`);
  }

  await ensureUniqueIndex("Order", "paymentId", "Order_paymentId_a2_unique",
    `"paymentId" IS NOT NULL AND "paymentId" <> ''`);
  await ensureUniqueIndex("User", "documentBlindIndex", "User_documentBlindIndex_a2_unique",
    `"documentBlindIndex" IS NOT NULL`);
  await ensureUniqueIndex("Commission", "idempotencyKey", "Commission_idempotencyKey_a2_unique",
    `"idempotencyKey" IS NOT NULL`);
  await ensureUniqueIndex("WalletTransaction", "idempotencyKey", "WalletTransaction_idempotencyKey_a2_unique",
    `"idempotencyKey" IS NOT NULL`);
  await ensureUniqueIndex("AgentWalletTx", "idempotencyKey", "AgentWalletTx_idempotencyKey_a2_unique",
    `"idempotencyKey" IS NOT NULL`);

  await ensureIndex("AgentProfile", "documentBlindIndex", "AgentProfile_documentBlindIndex_idx");
  await ensureIndex("AgentProfile", "pixKeyBlindIndex", "AgentProfile_pixKeyBlindIndex_idx");
  await ensureIndex("Order", "documentBlindIndex", "Order_documentBlindIndex_idx");

  await db.$disconnect();
  if (failures) {
    console.error(`完成但有 ${failures} 个唯一索引因存量重复未建成（见上），处理后重跑本脚本。`);
    process.exit(1);
  }
  console.log("A2 约束迁移完成（幂等，可重跑）。下一步: node prisma/encrypt-cpf-pix.js");
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

// 幂等添加退款/会员禁用字段（只加列，不动数据；避免 prisma db push 的其他 schema 漂移警告）
// 用法：node prisma/add-refund-fields.js
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const COLUMNS = [
  ["Order", "refundId", "TEXT"],
  ["Order", "refundStatus", "TEXT"],
  ["Order", "refundAmount", "REAL"],
  ["Order", "refundedAt", "DATETIME"],
  ["ReturnRequest", "mpRefundId", "TEXT"],
  ["ReturnRequest", "mpRefundStatus", "TEXT"],
  ["User", "disabledAt", "DATETIME"],
  ["User", "disabledReason", "TEXT"],
  ["Order", "deletedAt", "DATETIME"],
  ["Order", "deletedBy", "TEXT"],
  ["Order", "deleteReason", "TEXT"],
  ["Order", "customerHiddenAt", "DATETIME"],
  ["AgentProfile", "applicationDraftJson", "TEXT"],
  ["AgentProfile", "applicationStep", "INTEGER DEFAULT 1"],
  ["AgentProfile", "draftUpdatedAt", "DATETIME"],
];
(async () => {
  for (const [table, column, type] of COLUMNS) {
    const cols = await db.$queryRawUnsafe(`PRAGMA table_info("${table}")`);
    if (cols.some((c) => c.name === column)) { console.log(`已存在 ${table}.${column}`); continue; }
    await db.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${type}`);
    console.log(`已添加 ${table}.${column}`);
  }
  await db.$disconnect();
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

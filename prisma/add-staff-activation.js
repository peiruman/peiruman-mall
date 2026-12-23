// 幂等迁移：员工一次性激活链接（R-A06）。
// 用法（部署顺序：先部署新代码，再跑本脚本，最后重启服务；不要用 prisma db push 代替）：
//   node prisma/add-staff-activation.js
// 行为：
//  1) User 表缺 staffActivationPending 列时添加（BOOLEAN DEFAULT 0）。
//  2) 完成标记 SiteSetting.staffActivationMigrationV1 不存在时：存量员工
//     （role=admin 且 adminRole 非 super/空）一律强制重置——标记待激活、
//     密码换成随机不可用值、tokenVersion+1 使旧会话失效；全部完成后写标记。
//     超级管理员（adminRole=super 或空）不受影响。之后由超级管理员在「员工子账号」
//     逐个点「重发激活链接」把链接转交员工本人设新密码。
//  3) 标记已存在时直接跳过（幂等，不会重复锁定已激活员工）；
//     中途失败未写标记时可安全重跑（已锁定员工的激活链接不受影响）。
const crypto = require("crypto");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const MARKER_KEY = "staffActivationMigrationV1";

function unusablePasswordHash() {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(crypto.randomBytes(32).toString("hex"), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

(async () => {
  const cols = await db.$queryRawUnsafe(`PRAGMA table_info("User")`);
  if (!cols.some((c) => c.name === "staffActivationPending")) {
    await db.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "staffActivationPending" BOOLEAN DEFAULT 0`);
    console.log("已添加 User.staffActivationPending");
  } else {
    console.log("已存在 User.staffActivationPending");
  }
  const marker = await db.siteSetting.findUnique({ where: { key: MARKER_KEY } }).catch(() => null);
  if (marker) {
    console.log("存量员工强制重置已完成（标记存在），跳过");
    await db.$disconnect();
    return;
  }
  const staff = await db.$queryRawUnsafe(
    `SELECT id, email, adminRole FROM "User" WHERE role = 'admin' AND adminRole IS NOT NULL AND adminRole <> 'super'`);
  for (const u of staff) {
    await db.$executeRawUnsafe(
      `UPDATE "User" SET staffActivationPending = 1, mustChangePassword = 0, passwordHash = ?, tokenVersion = tokenVersion + 1 WHERE id = ?`,
      unusablePasswordHash(), u.id);
    console.log(`存量员工已强制重置（待激活）：${u.email}（${u.adminRole}）`);
  }
  await db.siteSetting.upsert({
    where: { key: MARKER_KEY },
    update: { value: new Date().toISOString() },
    create: { key: MARKER_KEY, value: new Date().toISOString() },
  });
  console.log(`完成：共锁定 ${staff.length} 名存量员工，请超级管理员在后台「员工子账号」逐个重发激活链接。`);
  await db.$disconnect();
})().catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

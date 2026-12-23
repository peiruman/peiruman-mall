// 把内裤产品从鞋袜分类（calcados-meias）拆到内裤分类（lingerie）。
// 只改 categoryId，不动价格/库存/规格，可重复跑（第二次移动 0 件）。
// 用法（服务器更新后跑一次）：cd /var/www/peiruman-mall && node prisma/split-underwear-category.js
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const UNDERWEAR_RE = /calcinha|cueca|suti[aã]|lingerie|roupa\s+[ií]ntima|fio\s+dental|内裤|内衣|文胸|胸罩/i;

async function main() {
  const parent = await db.category.findUnique({ where: { slug: "vestuario-calcados" } }).catch(() => null);
  const underwear = await db.category.upsert({
    where: { slug: "lingerie" },
    update: { active: true, ...(parent ? { parentId: parent.id } : {}) },
    create: {
      slug: "lingerie", namePt: "Calcinhas e Roupa Íntima", nameZh: "内裤内衣",
      icon: "🩲", sort: 92, parentId: parent?.id || null,
    },
  });
  const socks = await db.category.findUnique({ where: { slug: "calcados-meias" } });
  if (!socks) {
    console.log("未找到鞋袜分类 calcados-meias，已确保内裤分类 lingerie 存在，无产品可移动。");
    return;
  }
  const candidates = await db.product.findMany({
    where: { categoryId: socks.id },
    select: { id: true, slug: true, namePt: true, nameZh: true },
  });
  const moving = candidates.filter(p => UNDERWEAR_RE.test(`${p.namePt} ${p.nameZh}`));
  if (moving.length) {
    await db.product.updateMany({
      where: { id: { in: moving.map(p => p.id) } },
      data: { categoryId: underwear.id },
    });
  }
  console.log(`内裤分类拆分完成：从鞋袜分类移动 ${moving.length} 件到 lingerie（内裤内衣），鞋袜分类剩余 ${candidates.length - moving.length} 件。`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());

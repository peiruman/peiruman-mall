// 服饰鞋帽一级分类迁移（幂等）：旧 moda-feminina -> vestuario-calcados（Vestuário e Calçados / 服饰鞋帽）
// 用法：cd /var/www/peiruman-mall && node prisma/rename-moda-category.js
// 不跑也能用：前台链接已用新 slug，produtos 页别名兜底旧数据、旧链接 301 到新 slug。
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
(async () => {
  const neu = await db.category.findUnique({ where: { slug: "vestuario-calcados" } });
  const old = await db.category.findUnique({ where: { slug: "moda-feminina" } });
  if (!old && neu) { console.log("已是新分类 vestuario-calcados，无需迁移"); return; }
  if (!old && !neu) {
    await db.category.create({ data: { slug: "vestuario-calcados", namePt: "Vestuário e Calçados", nameZh: "服饰鞋帽", icon: "shirt", sort: 2, active: true } });
    console.log("已新建一级分类 vestuario-calcados（服饰鞋帽）"); return;
  }
  if (old && !neu) {
    await db.category.update({ where: { id: old.id }, data: { slug: "vestuario-calcados", namePt: "Vestuário e Calçados", nameZh: "服饰鞋帽", icon: "shirt", parentId: null, active: true } });
    console.log("已把 moda-feminina 改名为 vestuario-calcados（服饰鞋帽），商品/子类目不变"); return;
  }
  // 两者都在：旧类商品与子类目并入新类，旧类停用保留（不删数据）
  const movedP = await db.product.updateMany({ where: { categoryId: old.id }, data: { categoryId: neu.id } });
  const movedC = await db.category.updateMany({ where: { parentId: old.id }, data: { parentId: neu.id } });
  await db.category.update({ where: { id: old.id }, data: { active: false } });
  await db.category.update({ where: { id: neu.id }, data: { namePt: "Vestuário e Calçados", nameZh: "服饰鞋帽", icon: "shirt", parentId: null, active: true } });
  console.log(`已合并：商品 ${movedP.count}、子类目 ${movedC.count} 并入 vestuario-calcados，旧类已停用`);
})().catch(e => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());

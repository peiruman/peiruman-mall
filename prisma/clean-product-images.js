// 清理串入商品图集的首页海报/全局宣传图（幂等，可重复跑）
// 用法：cd /var/www/peiruman-mall && node prisma/clean-product-images.js
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const BAD = /hero-poster|home-banner|category-cover/i;
(async () => {
  const products = await db.product.findMany({ select: { id: true, slug: true, imageUrl: true, imagesJson: true } });
  let fixed = 0;
  for (const p of products) {
    let arr = []; try { arr = JSON.parse(p.imagesJson || "[]"); } catch {}
    const clean = [...new Set(arr.filter(u => u && !BAD.test(u)))];
    const mainBad = p.imageUrl && BAD.test(p.imageUrl);
    if (clean.length !== arr.length || mainBad) {
      await db.product.update({ where: { id: p.id }, data: {
        imagesJson: JSON.stringify(clean.length ? clean : (mainBad ? [] : [p.imageUrl].filter(Boolean))),
        ...(mainBad && clean[0] ? { imageUrl: clean[0] } : {}),
      }});
      fixed++; console.log("cleaned", p.slug);
    }
  }
  const listings = await db.agentProduct.findMany({ select: { id: true, customCover: true, customImagesJson: true } }).catch(() => []);
  for (const l of listings) {
    let arr = []; try { arr = JSON.parse(l.customImagesJson || "[]"); } catch {}
    const clean = arr.filter(u => u && !BAD.test(u));
    if (clean.length !== arr.length || (l.customCover && BAD.test(l.customCover))) {
      await db.agentProduct.update({ where: { id: l.id }, data: {
        customImagesJson: JSON.stringify(clean),
        ...(l.customCover && BAD.test(l.customCover) ? { customCover: clean[0] || null } : {}),
      }}); fixed++;
    }
  }
  console.log(`done, fixed ${fixed}`);
  await db.$disconnect();
})();

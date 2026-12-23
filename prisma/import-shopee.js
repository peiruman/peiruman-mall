// Shopee 店铺产品导入（189 件，来源：Shopee search_items API 两页 + 1 件详情核对，2026-12-21）
// 数据：prisma/shopee-products.json（葡语名、零售价=区间最低价 price_min、规格颜色、主图/图集 CDN URL；袜子 calcados-meias，内裤 lingerie 已拆分）
// ⚠️ 占位：供货价=零售价70%、成本价=零售价50%、库存=100，均为占位，导入后须在商家后台改真实供货/成本/库存。
// 幂等：按 slug=shopee-{itemid} upsert，可重复跑；重复跑会覆盖价格/名称/图片（后台改过的供货/成本价也会被占位价覆盖，改价后勿重跑）。
// 双规格：颜色(Cor)+数量装(Pares por kit)/尺码(Tamanho) 生成 ProductVariant 组合 SKU，前台产品页同时显示两组规格；
// 数量装价格按 Shopee price_min(最小装)→price_max(最大装) 随双数线性插值（无 price_max 时按双数比例），尺码不加价。
// 用法（服务器）：cd /var/www/peiruman-mall && node prisma/import-shopee.js
const { PrismaClient } = require("@prisma/client");
const products = require("./shopee-products.json");
const db = new PrismaClient();


const round2 = (n) => Math.round(n * 100) / 100;
// 葡语粘连词修正（与 src/lib/specText.ts 同口径）
const fixPt = (v) => String(v ?? "")
  .replace(/\bdepretos\b/gi, "de pretos").replace(/\bdebrancos\b/gi, "de brancos")
  .replace(/\bparesaleat[óo]rios\b/gi, "pares aleatórios").replace(/\bparespreto\b/gi, "pares preto")
  .replace(/\bdeleopardo\b/gi, "de leopardo").replace(/\bdezebra\b/gi, "de zebra")
  .replace(/\blistrascinzas\b/gi, "listras cinzas").replace(/\bgrandesvermelhos\b/gi, "grandes vermelhos")
  .replace(/\bcinzaescuro\b/gi, "cinza escuro").replace(/\bcastanhoclaro\b/gi, "castanho claro")
  .replace(/\bbrancoleitoso\b/gi, "branco leitoso").replace(/\bduplaaleat[óo]ria\b/gi, "dupla aleatória")
  .replace(/\bnacor\b/gi, "na cor").replace(/\baleatoria\b/gi, "aleatória").replace(/\bVarias\b/g, "Várias");
// 规格维度规范化：quantidade→Pares por kit/数量装，Size/size→Tamanho/尺码；数量装按双数升序（默认选中最小装=最低价）
function normalizeDims(dims) {
  return (dims || []).filter(d => d.values?.length).map(d => {
    const low = String(d.namePt || "").toLowerCase();
    const namePt = low === "quantidade" ? "Pares por kit" : (low === "size" ? "Tamanho" : d.namePt);
    const nameZh = namePt === "Pares por kit" ? "数量装" : namePt === "Tamanho" ? "尺码" : (d.nameZh || namePt);
    let values = d.values.map(v => ({ pt: fixPt(v.pt), zh: fixPt(v.zh || v.pt), ...(v.image ? { image: v.image } : {}) }));
    if (namePt === "Pares por kit") values = [...values].sort((a, b) => (parseInt(a.pt) || 0) - (parseInt(b.pt) || 0));
    return { namePt, nameZh, values };
  });
}
// 数量装价格：最小装=price(price_min)，最大装=priceMax(price_max)，中间按双数线性插值；无 priceMax 按双数比例
function packPrice(p, dims, opts) {
  const qDim = dims.find(d => d.namePt === "Pares por kit");
  if (!qDim) return p.price;
  const qty = parseInt(opts.find(o => o.dimPt === "Pares por kit")?.valuePt) || 0;
  const qtys = qDim.values.map(v => parseInt(v.pt) || 0).filter(Boolean);
  const minQ = Math.min(...qtys), maxQ = Math.max(...qtys);
  if (!qty || maxQ <= minQ) return p.price;
  if (p.priceMax && p.priceMax > p.price) return round2(p.price + (p.priceMax - p.price) * (qty - minQ) / (maxQ - minQ));
  return round2(p.price * qty / minQ);
}
function combosOf(dims) {
  let combos = [[]];
  for (const dim of dims) combos = combos.flatMap(c => dim.values.map(v =>
    [...c, { dimPt: dim.namePt, dimZh: dim.nameZh, valuePt: v.pt, valueZh: v.zh, ...(v.image ? { image: v.image } : {}) }]));
  return combos;
}

const UNDERWEAR_RE = /calcinha|cueca|suti[aã]|lingerie|roupa\s+[ií]ntima|fio\s+dental|内裤|内衣|文胸|胸罩/i;
async function main() {
  const parent = await db.category.findUnique({ where: { slug: "vestuario-calcados" } }).catch(() => null);
  const socksCategory = await db.category.upsert({
    where: { slug: "calcados-meias" },
    update: {},
    create: { slug: "calcados-meias", namePt: "Calçados e Meias", nameZh: "鞋袜", icon: "🧦", sort: 90, parentId: parent?.id || null },
  });
  const underwearCategory = await db.category.upsert({
    where: { slug: "lingerie" },
    update: { active: true, ...(parent ? { parentId: parent.id } : {}) },
    create: { slug: "lingerie", namePt: "Calcinhas e Roupa Íntima", nameZh: "内裤内衣", icon: "🩲", sort: 92, parentId: parent?.id || null },
  });
  let created = 0, updated = 0, variantCount = 0, underwearCount = 0;
  for (const p of products) {
    const isUnderwear = p.categorySlug === "lingerie" || UNDERWEAR_RE.test(p.namePt || "");
    if (isUnderwear) underwearCount++;
    const category = isUnderwear ? underwearCategory : socksCategory;
    const dims = normalizeDims(p.specDims);
    const combos = dims.length ? combosOf(dims) : [];
    const data = {
      namePt: fixPt(p.namePt),
      nameZh: p.namePt, // 中文名待补，先同葡语
      descPt: `${p.namePt} — qualidade PEIRUMAN, conforto para o dia todo. Envio rápido para todo o Brasil, troca em até 7 dias.`,
      descZh: "Shopee 导入产品，中文详情待补。供货价/成本价为占位（零售价70%/50%），待后台改真实价。",
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      agentPrice: p.agentPrice, // 占位：零售价70%
      costPrice: p.costPrice,   // 占位：零售价50%
      stock: p.stock,           // 占位：100
      imageUrl: p.imageUrl,
      imagesJson: JSON.stringify(p.images),
      colorsJson: JSON.stringify(p.colors),
      sizesJson: JSON.stringify(p.sizes),
      specDimsJson: JSON.stringify(dims),
      categoryId: category.id,
      active: true,
      status: "active",
      salesCount: p.salesCount || 0,
      attributesJson: JSON.stringify({
        source: "shopee-import-2026-12-21",
        shopeeItemId: p.shopeeItemId,
        shopeeCatId: p.shopeeCatId,
        pricePlaceholder: p.pricePlaceholder,
      }),
    };
    const existing = await db.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
    const product = await db.product.upsert({ where: { slug: p.slug }, update: data, create: { slug: p.slug, ...data } });
    if (existing) updated++; else created++;
    // 双规格 SKU 组合（颜色×数量装/尺码）：前台靠 variants+dims 同时显示两组规格，价格随数量装变
    if (combos.length) {
      const keys = [];
      for (let i = 0; i < combos.length; i++) {
        const opts = combos[i];
        const key = opts.map(o => `${o.dimPt}=${o.valuePt}`).join("|"); keys.push(key);
        const price = packPrice(p, dims, opts);
        const vData = {
          skuCode: `SH${p.shopeeItemId}-${i + 1}`,
          optionsJson: JSON.stringify(opts),
          namePt: opts.map(o => o.valuePt).join(" · "),
          nameZh: opts.map(o => o.valueZh).join(" · "),
          price, agentPrice: round2(price * 0.7), costPrice: round2(price * 0.5), // 占位70%/50%
          stock: 10, // 占位：每组合10件，待后台改真实库存
          imageUrl: opts.find(o => o.image)?.image || p.imageUrl,
          active: true, sort: i,
        };
        await db.productVariant.upsert({
          where: { productId_optionsKey: { productId: product.id, optionsKey: key } },
          update: vData, create: { productId: product.id, optionsKey: key, ...vData },
        });
        variantCount++;
      }
      await db.productVariant.updateMany({ where: { productId: product.id, optionsKey: { notIn: keys } }, data: { active: false } });
      await db.product.update({ where: { id: product.id }, data: { stock: combos.length * 10 } });
    }
  }
  console.log(`Shopee 导入完成：共 ${products.length} 件（内裤 ${underwearCount} 件入 lingerie，其余入 calcados-meias），新建 ${created}，更新 ${updated}，规格组合SKU ${variantCount} 个`);
  console.log("提醒：供货价(70%)/成本价(50%)/库存(100)为占位，请在商家后台改真实值；改价后勿重复跑本脚本。");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());

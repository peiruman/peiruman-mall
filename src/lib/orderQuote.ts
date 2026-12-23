// 结账报价计算（服务端复核价格）：报价快照与下单共用同一口径
import { db } from "./db";
import { calcFreight } from "./freight";
import { effectivePrice, minPrice } from "./pricing";
import { variantFloor } from "./inventory";
import { ruleSettings } from "./rules";
import { parseActivityConfig, activityDiscountActive, isActivityProduct } from "./activity";

export class QuoteError extends Error { status = 400; }
import { round2 } from "./money"; // 优惠金额一律整数分口径，与下单/退款一致

export async function computeQuote(b: any) {
  const items = b.items || [];
  if (!items.length) throw new QuoteError("Carrinho vazio / 购物车为空");
  let subtotal = 0; const orderItems: any[] = []; const productById = new Map<string, any>(); const itemAgents: (string | null)[] = []; let agentSlug: string | null = null; const freightGroups = new Map<string, number>();
  const stockUsed = new Map<string, number>(); // 同 SKU/商品多行聚合数量查库存，防拆行超卖
  for (const item of items) {
    const qty = parseInt(item.qty || 0);
    if (!qty || qty <= 0) throw new QuoteError("Quantidade inválida / 数量无效");
    const p = await db.product.findUnique({ where: { id: item.productId } });
    if (!p || !p.active) throw new QuoteError(`Produto indisponível: ${item.name || item.productId}`);
    const variantCount = await db.productVariant.count({ where: { productId: p.id, active: true } });
    let variant: any = null;
    if (variantCount > 0) {
      if (!item.variantId) throw new QuoteError(`Selecione a especificação: ${p.namePt} / 请选择规格`);
      variant = await db.productVariant.findFirst({ where: { id: item.variantId, productId: p.id, active: true } });
      if (!variant) throw new QuoteError(`SKU indisponível: ${p.namePt}`);
      const usedV = (stockUsed.get(`v:${variant.id}`) || 0) + qty; stockUsed.set(`v:${variant.id}`, usedV);
      if (variant.stock < usedV) throw new QuoteError(`Estoque insuficiente: ${p.namePt} ${variant.namePt}`);
    } else {
      const usedP = (stockUsed.get(`p:${p.id}`) || 0) + qty; stockUsed.set(`p:${p.id}`, usedP);
      if (p.stock < usedP) throw new QuoteError(`Estoque insuficiente: ${p.namePt}`);
    }
    let unitPrice = variant ? variant.price : p.price;
    let itemAgent: string | null = null;
    if (item.agentSlug) {
      const agent = await db.agentProfile.findUnique({ where: { slug: item.agentSlug } });
      if (agent && agent.status === "approved" && agent.identityStatus === "approved") {
        const listing = await db.agentProduct.findUnique({ where: { agentId_productId: { agentId: agent.id, productId: p.id } } });
        if (listing && listing.active) {
          itemAgent = agent.slug;
          if (!agentSlug) agentSlug = agent.slug; // 混店多代理：订单归因只认第一个，佣金逐行归因（itemAgents）
          if (variant) {
            const vp = await db.agentVariantPrice.findUnique({ where: { agentId_variantId: { agentId: agent.id, variantId: variant.id } } });
            // 代理价不得低于当前限价/等级供货价（商家事后调高限价/供货价时报价自动兜底）
            unitPrice = vp && vp.active ? Math.max(vp.sellPrice, variantFloor(variant, agent.level))
              : Math.max(variantFloor(variant, agent.level), round2(variant.price * (effectivePrice(listing) / p.price)));
          } else unitPrice = Math.max(effectivePrice(listing), minPrice(p, agent.level)); // 限价/等级供货价兜底
        }
      }
    }
    productById.set(p.id, p);
    subtotal += unitPrice * qty;
    freightGroups.set(p.freightTemplate || "correios-pac", (freightGroups.get(p.freightTemplate || "correios-pac") || 0) + (variant?.weightGrams || p.weightGrams || 300) * qty);
    itemAgents.push(itemAgent);
    orderItems.push({ productId: p.id, name: p.namePt, color: item.color || null, size: item.size || null, qty, unitPrice: round2(unitPrice),
      variantId: variant?.id || null, variantName: variant ? `${variant.namePt} / ${variant.nameZh}` : null, skuCode: variant?.skuCode || null });
  }
  subtotal = round2(subtotal);
  const { freight, agentFreightSubsidy } = await calcFreight([...freightGroups].map(([templateKey, weightGrams]) => ({ templateKey, weightGrams })), b.form?.cep || "", subtotal, !!agentSlug);
  // 本周特惠活动折扣（后台统一设置）：只对特惠商品、总部直营行生效（代理价行不叠加，保护限价/佣金）；
  // 到期/未开始自动失效恢复原价。与展示价同一判定，结账价=展示价口径。
  const actRow = await db.siteSetting.findUnique({ where: { key: "activityConfig" } }).catch(() => null);
  const actCfg = parseActivityConfig(actRow?.value);
  let activityDiscount = 0;
  if (activityDiscountActive(actCfg)) {
    activityDiscount = round2(orderItems.reduce((sum, oi, i) =>
      sum + (!itemAgents[i] && isActivityProduct(actCfg, productById.get(oi.productId)) ? oi.unitPrice * oi.qty * actCfg.discountPercent / 100 : 0), 0));
  }
  const afterActivity = round2(subtotal - activityDiscount);
  let couponRaw = 0; let usedCoupon: any = null;
  if (b.couponCode) {
    const coupon = await db.coupon.findUnique({ where: { code: String(b.couponCode).toUpperCase() }, include: { agent: true } });
    const now = new Date();
    const agentOk = !coupon?.agentId || coupon.agent?.slug === agentSlug;
    if (coupon && coupon.active && coupon.status === "approved" && agentOk && subtotal >= coupon.minOrder
      && (!coupon.startsAt || coupon.startsAt <= now) && (!coupon.expiresAt || coupon.expiresAt >= now)
      && (!coupon.usageLimit || coupon.usedCount < coupon.usageLimit)) {
      couponRaw = round2(coupon.type === "percent" ? afterActivity * coupon.value / 100 : coupon.value);
      usedCoupon = coupon;
    }
  }
  const now2 = new Date();
  const agentRow = agentSlug ? await db.agentProfile.findUnique({ where: { slug: agentSlug } }) : null;
  const promos = await db.promotion.findMany({ where: { status: "approved",
    OR: [{ agentId: null }, ...(agentRow ? [{ agentId: agentRow.id }] : [])] } });
  let promoDiscount = 0;
  for (const pr of promos) {
    if (pr.startsAt && pr.startsAt > now2) continue;
    if (pr.endsAt && pr.endsAt < now2) continue;
    const ids: string[] = JSON.parse(pr.productIdsJson || "[]");
    if (pr.type === "full_reduction" && subtotal >= pr.threshold && (!ids.length || orderItems.some(oi => ids.includes(oi.productId))))
      promoDiscount = Math.max(promoDiscount, pr.discount);
    if (pr.type === "bundle" && pr.bundlePrice && ids.length && ids.every(id => orderItems.some(oi => oi.productId === id))) {
      // 套装按套数计：套数 = 各套装商品数量的最小值，每套折扣 = 每套原价合计 - 套装价
      const uniqIds = [...new Set(ids)];
      const perId = uniqIds.map(id => {
        const lines = orderItems.filter(oi => oi.productId === id);
        const qtySum = lines.reduce((s, oi) => s + oi.qty, 0);
        const avg = qtySum ? lines.reduce((s, oi) => s + oi.unitPrice * oi.qty, 0) / qtySum : 0;
        return { qtySum, avg };
      });
      const sets = Math.min(...perId.map(x => x.qtySum));
      const perSetSum = perId.reduce((s, x) => s + x.avg, 0);
      if (sets > 0) promoDiscount = Math.max(promoDiscount, sets * Math.max(0, perSetSum - pr.bundlePrice));
    }
    if (pr.type === "flash" && ids.length && pr.discount > 0) {
      const flashSum = orderItems.filter(oi => ids.includes(oi.productId)).reduce((s, oi) => s + oi.unitPrice * oi.qty, 0);
      promoDiscount = Math.max(promoDiscount, flashSum * Math.min(0.9, pr.discount)); // 折扣率钳制 (0,0.9]
    }
  }
  promoDiscount = round2(promoDiscount);
  // 优惠券与 Pix 折扣不叠加：自动取优惠金额大的那个（同额优先优惠券）；
  // Pix 胜出时优惠券不核销（usedCoupon 置空，不扣使用次数）。活动满减/秒杀与此独立。
  const { maxDiscountRate, pixDiscountPercent } = await ruleSettings();
  const pixRaw = b.method === "pix" ? round2(afterActivity * pixDiscountPercent / 100) : 0; // Pix 按活动价后金额，与商品卡 Pix 价一致
  let couponDiscount = couponRaw; let pixDiscount = pixRaw;
  let appliedBenefit: "coupon" | "pix" | null = couponRaw > 0 ? "coupon" : pixRaw > 0 ? "pix" : null;
  if (couponRaw > 0 && pixRaw > 0) {
    if (couponRaw >= pixRaw) { pixDiscount = 0; appliedBenefit = "coupon"; }
    else { couponDiscount = 0; usedCoupon = null; appliedBenefit = "pix"; }
  }
  promoDiscount = round2(promoDiscount + activityDiscount); // 活动折扣并入活动优惠展示
  let discount = round2(couponDiscount + promoDiscount);
  // 总折扣上限：券+活动+Pix 合计不超过小计的 maxDiscountRate（默认60%），防折扣击穿毛利
  const cap = round2(subtotal * maxDiscountRate);
  let discountCapped = false;
  if (discount + pixDiscount > cap) {
    discountCapped = true;
    const excess = discount + pixDiscount - cap;
    const cutPix = Math.min(pixDiscount, excess); pixDiscount = round2(pixDiscount - cutPix);
    discount = round2(discount - (excess - cutPix));
  }
  if (discountCapped) { // 上限裁剪后同步分项，避免界面分项与总折扣对不上
    couponDiscount = Math.max(0, round2(discount - promoDiscount));
    if (couponDiscount === 0 && usedCoupon) usedCoupon = null;
    appliedBenefit = pixDiscount > couponDiscount ? "pix" : couponDiscount > 0 ? "coupon" : pixDiscount > 0 ? "pix" : null;
  }
  const total = Math.max(0, round2(subtotal + freight - discount - pixDiscount));
  return { orderItems, itemAgents, subtotal, freight, agentFreightSubsidy, discount, pixDiscount, total, agentSlug, usedCoupon, discountCapped, maxDiscountRate,
    couponDiscount, couponRaw, pixRaw, promoDiscount, activityDiscount, activityDiscountPercent: activityDiscount > 0 ? actCfg.discountPercent : 0, appliedBenefit, pixDiscountPercent };
}
export function quoteSnapshot(q: any, b: any) {
  return { items: q.orderItems.map((i: any) => ({ productId: i.productId, variantId: i.variantId, qty: i.qty, unitPrice: i.unitPrice })),
    subtotal: q.subtotal, freight: q.freight, discount: q.discount, pixDiscount: q.pixDiscount, total: q.total,
    couponDiscount: q.couponDiscount, activityDiscount: q.activityDiscount || 0, pixRaw: q.pixRaw, couponRaw: q.couponRaw, appliedBenefit: q.appliedBenefit, pixDiscountPercent: q.pixDiscountPercent,
    method: b.method, couponCode: q.usedCoupon ? q.usedCoupon.code : null, agentSlug: q.agentSlug, cep: b.form?.cep || "" };
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeQuote, quoteSnapshot, QuoteError } from "@/lib/orderQuote";
import { ruleSettings } from "@/lib/rules";

// 结账报价快照：10分钟有效；价格/运费/折扣变化后旧报价下单会被要求重新确认
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const rules = await ruleSettings();
  if (rules.pauseOrders)
    return NextResponse.json({ error: `${rules.maintenanceNoticePt} / ${rules.maintenanceNoticeZh}`, code: "PAUSED" }, { status: 503 });
  try {
    const q = await computeQuote(b);
    const expiresAt = new Date(Date.now() + 10 * 60000);
    const quote = await db.checkoutQuote.create({ data: {
      snapshotJson: JSON.stringify(quoteSnapshot(q, b)), total: q.total, expiresAt } });
    return NextResponse.json({ ok: true, quoteId: quote.id, expiresAt, validMinutes: 10,
      subtotal: q.subtotal, freight: q.freight, discount: q.discount, pixDiscount: q.pixDiscount, total: q.total,
      discountCapped: q.discountCapped, couponDiscount: q.couponDiscount, couponRaw: q.couponRaw, pixRaw: q.pixRaw, promoDiscount: q.promoDiscount, appliedBenefit: q.appliedBenefit, pixDiscountPercent: q.pixDiscountPercent,
      items: q.orderItems.map(i => ({ productId: i.productId, variantId: i.variantId, qty: i.qty, unitPrice: i.unitPrice, name: i.name, variantName: i.variantName })) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Erro" }, { status: e instanceof QuoteError ? 400 : 500 });
  }
}

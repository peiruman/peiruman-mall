import { db, getSettings } from "./db";
export async function taxReport(month: string) { // YYYY-MM
  const [y, m] = month.split("-").map(Number);
  const start = new Date(y, m - 1, 1), end = new Date(y, m, 1);
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const rate = parseFloat(s.taxRatePercent || "6") / 100;
  const orders = await db.order.findMany({ where: { createdAt: { gte: start, lt: end },
    status: { in: ["paid", "shipped", "delivered", "refunded"] } }, include: { invoices: true } });
  const refunds = await db.returnRequest.findMany({ where: { refundedAt: { gte: start, lt: end } } });
  const gross = orders.reduce((a, o) => a + o.total + (o.walletUsed || 0), 0);
  const refundTotal = refunds.reduce((a, r) => a + r.refundAmount, 0);
  const net = Math.max(0, gross - refundTotal);
  const invoices = orders.flatMap(o => o.invoices);
  return { month, regime: s.taxRegime || "Simples Nacional Anexo I", ratePercent: rate * 100,
    orders: orders.length, gross, refunds: refundTotal, net, estimatedTax: Math.round(net * rate * 100) / 100,
    invoiceCount: invoices.length, invoiceTotal: invoices.reduce((a, i) => a + i.amount, 0),
    demoInvoices: invoices.filter(i => i.demo).length,
    rows: orders.map(o => ({ code: o.code, date: o.createdAt.toISOString().slice(0, 10), total: o.total,
      walletUsed: o.walletUsed || 0, method: o.paymentMethod, agent: o.agentSlug || "",
      invoice: o.invoices[0]?.number || "", invoiceDemo: o.invoices[0]?.demo ?? null })) };
}

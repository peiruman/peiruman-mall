// 运营/财务报表共用口径（看板、财务报表页、CSV 导出共用，避免各算各的）。
// 利润口径：已付款订单（status=paid/shipped/delivered）订单总额 total（折扣后、含运费）
//   − 商品成本 Σ qty×costPrice（优先 ProductVariant.costPrice，为 0/缺失时回退 Product.costPrice；
//     两者都为 0 视为「无成本数据」，该件成本按 0 计并计入覆盖率分母，利润为高估估算）
//   − 代理佣金（该订单 Commission 合计，含 pending/available/frozen/withdrawn 与负数 recovery，
//     不含已冲回 reversed）。
// 未扣除：Mercado Pago 手续费、实际运费支出、税费、退款（退款单不计入销售额，单独统计）。
// 日期分桶按 America/Sao_Paulo（与看板一致）；订单无 paidAt 字段，以 createdAt 归期。
import { db } from "./db";

export const PAID_STATUSES = ["paid", "shipped", "delivered"];
export const spDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
export const spMonth = (d: Date) => spDay(d).slice(0, 7);

export interface OrderFinancial {
  code: string; createdAt: Date; total: number; agentSlug: string | null;
  cost: number; items: number; costKnownItems: number; commission: number; profit: number;
}

export async function paidOrderFinancials(since?: Date): Promise<OrderFinancial[]> {
  const orders = await db.order.findMany({
    where: { status: { in: PAID_STATUSES }, ...(since ? { createdAt: { gte: since } } : {}) },
    select: {
      code: true, createdAt: true, total: true, agentSlug: true,
      items: { select: { qty: true,
        variant: { select: { costPrice: true } },
        product: { select: { costPrice: true } } } },
      commissions: { select: { amount: true, status: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return orders.map(o => {
    let cost = 0, items = 0, costKnownItems = 0;
    for (const it of o.items) {
      const unit = it.variant?.costPrice && it.variant.costPrice > 0
        ? it.variant.costPrice : (it.product?.costPrice || 0);
      cost += unit * it.qty; items += it.qty;
      if (unit > 0) costKnownItems += it.qty;
    }
    const commission = o.commissions
      .filter(c => c.status !== "reversed").reduce((s, c) => s + c.amount, 0);
    return { code: o.code, createdAt: o.createdAt, total: o.total, agentSlug: o.agentSlug,
      cost, items, costKnownItems, commission, profit: o.total - cost - commission };
  });
}

export interface FinancialSummary {
  orders: number; sales: number; cost: number; commission: number; profit: number;
  agentSales: number; selfSales: number; items: number; costKnownItems: number;
  costCoverage: number; // 0-1，有成本数据的件数占比
}
export function sumFinancials(rows: OrderFinancial[]): FinancialSummary {
  const s: FinancialSummary = { orders: rows.length, sales: 0, cost: 0, commission: 0, profit: 0,
    agentSales: 0, selfSales: 0, items: 0, costKnownItems: 0, costCoverage: 1 };
  for (const r of rows) {
    s.sales += r.total; s.cost += r.cost; s.commission += r.commission; s.profit += r.profit;
    if (r.agentSlug) s.agentSales += r.total; else s.selfSales += r.total;
    s.items += r.items; s.costKnownItems += r.costKnownItems;
  }
  s.costCoverage = s.items ? s.costKnownItems / s.items : 1;
  return s;
}

export interface PeriodRow extends FinancialSummary { period: string; refunds: number; refundAmount: number }

// 按日/按月分桶（含无订单的空期，便于趋势图与报表连续）；退款按退款单 createdAt 归期（无 refundedAt 字段）。
export async function periodFinancials(granularity: "day" | "month", periods: number): Promise<PeriodRow[]> {
  const now = new Date();
  const since = granularity === "day"
    ? new Date(now.getTime() - (periods + 1) * 864e5)
    : new Date(now.getTime() - (periods + 1) * 31 * 864e5);
  const [rows, refunded] = await Promise.all([
    paidOrderFinancials(since),
    db.order.findMany({ where: { status: "refunded", createdAt: { gte: since } },
      select: { createdAt: true, total: true } }),
  ]);
  const keyOf = granularity === "day" ? spDay : spMonth;
  const keys: string[] = [];
  for (let i = periods - 1; i >= 0; i--) {
    const d = granularity === "day"
      ? new Date(now.getTime() - i * 864e5)
      : new Date(now.getFullYear(), now.getMonth() - i, 15);
    const k = keyOf(d);
    if (!keys.includes(k)) keys.push(k);
  }
  return keys.map(period => {
    const inPeriod = rows.filter(r => keyOf(r.createdAt) === period);
    const refs = refunded.filter(r => keyOf(r.createdAt) === period);
    return { period, ...sumFinancials(inPeriod),
      refunds: refs.length, refundAmount: refs.reduce((s, r) => s + r.total, 0) };
  });
}

export const PROFIT_NOTE =
  "利润口径：已付款订单总额（折扣后含运费）− 商品成本（规格/产品 costPrice）− 代理佣金（不含已冲回）；未扣 MP 手续费、实际运费与税费。成本价为 0 的商品视为无成本数据，利润会高估，请看成本覆盖率。";

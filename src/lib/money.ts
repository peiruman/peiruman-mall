// 金额精度（A2）：所有资金计算先转整数分（centavos）再运算，最后转回 BRL 元。
// DB 列仍为 Float（见下方 Decimal 评估），但写入值一律经 round2 落到整分，
// 读出汇总一律 sumMoney 按分求和，避免 0.1+0.2 类浮点误差在佣金/退款/提现/钱包对账时放大。
//
// 【Float 全量迁移 Decimal 评估（A2 结论：本阶段不强行全改）】
// - 现状：schema.prisma 约 50+ 个 Float 金额列（Product/Order/Commission/Withdrawal/
//   WalletTransaction/AgentWalletTx/Coupon/GiftCard/Settlement 等，另有佣金率/尺寸等非金额 Float）。
// - 阻塞 1：数据源 provider=sqlite，Prisma 的 Decimal 类型在 SQLite 上不受支持
//   （Decimal 仅 PostgreSQL/MySQL/SQL Server/MongoDB）；改 Decimal 必须先切 PostgreSQL，
//   属部署级迁移（数据搬运、连接串、备份/回滚演练），不能与代码改造同批硬上。
// - 阻塞 2：Decimal 在 JS 侧是 Decimal 对象而非 number，全站数百处算术/JSON 序列化/
//   toFixed/前端展示都要改口径，一次全改回归面过大，且与 A 阶段「资金路径先稳」相悖。
// - 本阶段替代：整数分辅助库（本文件）接入佣金/退款/提现/钱包等关键计算点 +
//   DB 唯一约束防重复记账（prisma/add-a2-constraints.js）；金额写入整分、汇总按分。
// - 后续路径（二选一，需单独排期+备份+演练）：① 切 PostgreSQL 后 Float→Decimal(12,2)
//   分表迁移；或 ② 新增 *Cents Int 列双写、校验后切读、再删 Float 列。
//   在此之前新代码禁止裸用 Math.round(n*100)/100，一律走本文件。

/** BRL 元 -> 整数分。字符串十进制解析，避免 2.675 这类二进制浮点截断误差；四舍五入（half away from zero）。 */
export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  // 用最短往返字符串取十进制表示（String(2.675)==="2.675"），再按位进位到分
  const s = String(n);
  if (/[eE]/.test(s)) return Math.round(n * 100); // 极大/极小科学计数法兜底
  const neg = s.startsWith("-");
  const [intPart, fracPart = ""] = s.replace("-", "").split(".");
  const frac = (fracPart + "000").slice(0, 3); // 前两位是分，第三位决定进位
  let cents = parseInt(intPart || "0", 10) * 100 + parseInt(frac.slice(0, 2), 10);
  if (parseInt(frac[2], 10) >= 5) cents += 1;
  return neg ? -cents : cents;
}

/** 整数分 -> BRL 元（整分值，Float 存储无尾差）。 */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/** 四舍五入到分（替代各处 Math.round(n*100)/100）。 */
export function round2(value: number | string | null | undefined): number {
  return fromCents(toCents(value));
}

/** 多个金额按分求和（汇总/对账用，防浮点累积误差）。 */
export function sumMoney(values: Iterable<number | string | null | undefined>): number {
  let cents = 0;
  for (const v of values) cents += toCents(v);
  return fromCents(cents);
}

export function addMoney(a: number, b: number): number {
  return fromCents(toCents(a) + toCents(b));
}

export function subMoney(a: number, b: number): number {
  return fromCents(toCents(a) - toCents(b));
}

/** 金额 × 比例（如佣金率/退款比例），按分四舍五入。 */
export function mulRate(amount: number, rate: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(rate)) return 0;
  return fromCents(Math.round(toCents(amount) * rate));
}

/** 金额 × 百分比（如 Pix 折扣 2 表示 2%），按分四舍五入。 */
export function percentOf(amount: number, percent: number): number {
  return mulRate(amount, percent / 100);
}

/** 两个金额是否在 1 分内相等（对账勾稽容差）。 */
export function moneyEq(a: number, b: number): boolean {
  return Math.abs(toCents(a) - toCents(b)) <= 1;
}

// 多规格 SKU / 库存流水 / 退货通知（第一批迁移自旧系统 2.6.7 设计，精简实现）
import { db } from "./db";

export type SpecDim = { namePt: string; nameZh: string; values: { pt: string; zh: string; image?: string }[] }; // image=规格值实物图
export type SpecOption = { dimPt: string; dimZh: string; valuePt: string; valueZh: string; image?: string };

export function parseDims(json: string): SpecDim[] {
  try { const d = JSON.parse(json || "[]"); return Array.isArray(d) ? d : []; } catch { return []; }
}
// 笛卡尔积生成组合（最多3维、合计≤120，沿用旧系统上限）
export function specCombos(dims: SpecDim[]): SpecOption[][] {
  if (!dims.length || dims.length > 3) throw new Error("Especificações: 1 a 3 dimensões / 规格维度须为1-3个");
  let combos: SpecOption[][] = [[]];
  for (const dim of dims) {
    if (!dim.namePt || !dim.values?.length) throw new Error("Dimensão sem valores / 维度缺少选项");
    if (dim.values.length > 60) throw new Error("Máx. 60 opções por dimensão / 每维最多60个选项");
    combos = combos.flatMap(c => dim.values.map(v => [...c, { dimPt: dim.namePt, dimZh: dim.nameZh || dim.namePt, valuePt: v.pt, valueZh: v.zh || v.pt, ...(v.image ? { image: v.image } : {}) }]));
    if (combos.length > 120) throw new Error("Máx. 120 combinações / 组合合计最多120个");
  }
  return combos;
}
export const optionsKey = (opts: SpecOption[]) => opts.map(o => `${o.dimPt}=${o.valuePt}`).join("|");
export const variantName = (opts: SpecOption[], zh: boolean) => opts.map(o => zh ? o.valueZh : o.valuePt).join(" · ");
export function skuFromOptions(prefix: string, opts: SpecOption[], idx: number) {
  const clean = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 8);
  const parts = opts.map(o => clean(o.valuePt)).filter(Boolean);
  return [clean(prefix) || "SKU", ...parts].join("-").slice(0, 40) || `SKU-${idx + 1}`;
}
// SKU 等级供货价/限价（与商品级 pricing 同规则）
export function variantCost(v: any, level?: string | null): number {
  if (level === "gold" && v.agentPriceGold != null) return v.agentPriceGold;
  if ((level === "gold" || level === "silver") && v.agentPriceSilver != null) return v.agentPriceSilver;
  return v.agentPrice;
}
export function variantFloor(v: any, level?: string | null): number {
  return v.minSellPrice != null ? v.minSellPrice : variantCost(v, level);
}
// 库存增减 + 流水（variantId 为空时动商品级库存）
// 防超卖：扣减走数据库条件更新（库存>=购买数才扣），10人同时抢5件只有5单成功，库存永不为负
export class SoldOutError extends Error {}
// SQLite 并发写锁重试（正式 PostgreSQL 行锁同样兼容条件更新语义）
async function withBusyRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e: any) {
      if (i >= 12 || !/locked|busy|timeout/i.test(e?.message || "")) throw e;
      await new Promise(r => setTimeout(r, 30 + i * 40));
    }
  }
}
export async function adjustStock(opts: { productId: string; variantId?: string | null; delta: number; reason: string; ref?: string }) {
  const { productId, variantId, delta, reason, ref = "" } = opts;
  if (!delta) return null;
  if (variantId) {
    if (delta < 0) {
      const r = await withBusyRetry(() => db.productVariant.updateMany({
        where: { id: variantId, active: true, stock: { gte: -delta } },
        data: { stock: { decrement: -delta } } }));
      if (!r.count) throw new SoldOutError("Esgotado / 已售罄，库存不足");
    } else {
      await withBusyRetry(() => db.productVariant.update({ where: { id: variantId }, data: { stock: { increment: delta } } }));
    }
    const v = await db.productVariant.findUnique({ where: { id: variantId } });
    const agg = await db.productVariant.aggregate({ where: { productId, active: true }, _sum: { stock: true } });
    await db.product.update({ where: { id: productId }, data: { stock: agg._sum.stock || 0 } }).catch(() => {});
    return withBusyRetry(() => db.stockMovement.create({ data: { productId, variantId, delta, balanceAfter: v?.stock ?? 0, reason, ref } }));
  }
  if (delta < 0) {
    const r = await withBusyRetry(() => db.product.updateMany({
      where: { id: productId, active: true, stock: { gte: -delta } },
      data: { stock: { decrement: -delta } } }));
    if (!r.count) throw new SoldOutError("Esgotado / 已售罄，库存不足");
  } else {
    await withBusyRetry(() => db.product.update({ where: { id: productId }, data: { stock: { increment: delta } } }));
  }
  const p = await db.product.findUnique({ where: { id: productId } });
  return withBusyRetry(() => db.stockMovement.create({ data: { productId, delta, balanceAfter: p?.stock ?? 0, reason, ref } }));
}
export async function notifyAgentBySlug(slug: string | null | undefined, titlePt: string, titleZh: string, bodyPt = "", bodyZh = "") {
  if (!slug) return;
  const agent = await db.agentProfile.findUnique({ where: { slug } });
  if (agent) await db.notification.create({ data: { agentId: agent.id, audience: "agent", titlePt, titleZh, bodyPt, bodyZh } }).catch(() => {});
}
export const RETURN_FLOW = ["requested", "approved", "returning", "received", "qc_passed", "refunded"] as const;
export function returnStatusLabel(status: string, zh: boolean, returnType?: string) {
  if (returnType === "refund_only") { // 仅退款无寄回：待审核→审核通过→退款完成（旧寄回状态归一为审核通过）
    const m: Record<string, [string, string]> = {
      requested: ["Em análise", "待审核"], approved: ["Aprovado — aguardando reembolso", "审核通过·待退款"],
      returning: ["Aprovado — aguardando reembolso", "审核通过·待退款"], received: ["Aprovado — aguardando reembolso", "审核通过·待退款"],
      qc_passed: ["Aprovado — aguardando reembolso", "审核通过·待退款"], qc_failed: ["Aprovado — aguardando reembolso", "审核通过·待退款"],
      rejected: ["Recusado", "已驳回"], refunded: ["Reembolso concluído", "退款完成"], cancelled: ["Cancelado", "已撤销"],
    };
    return m[status]?.[zh ? 1 : 0] || status;
  }
  const map: Record<string, [string, string]> = {
    requested: ["Solicitada", "已申请"], approved: ["Aprovada — envie o produto", "审核通过·请寄回"],
    rejected: ["Recusada", "已驳回"], returning: ["A caminho (devolução)", "寄回中"],
    received: ["Recebida — em inspeção", "已收到·质检中"], qc_passed: ["Inspeção aprovada", "质检通过"],
    qc_failed: ["Inspeção reprovada", "质检未通过"], refunded: ["Reembolsado", "已退款"], cancelled: ["Cancelada", "已撤销"],
  };
  return map[status]?.[zh ? 1 : 0] || status;
}

// 订单发货流水线状态机：待开票 → 已开票 →（打印面单）待发货 → 已发货 → 已签收
// 阶段由订单状态 + 是否已开 NF-e + 是否已打单派生，不单独存阶段字段，避免与真实状态不一致。
// 可配置跳过开票（settings.shipSkipInvoice=1）：已付款订单直接可打单。
export type PipelineStage =
  | "pending_payment" // 待付款（未进流水线）
  | "pending_invoice" // 待开票
  | "invoiced"        // 已开票（待打印面单）
  | "to_ship"         // 待发货（面单已打印，提示发货）
  | "shipped"         // 已发货
  | "delivered"       // 已签收
  | "cancelled"
  | "refunded";

export const STAGE_LABELS: Record<PipelineStage, [string, string]> = {
  pending_payment: ["待付款", "Aguardando pagamento"],
  pending_invoice: ["待开票", "Aguardando NF-e"],
  invoiced: ["已开票", "NF-e emitida"],
  to_ship: ["待发货", "Etiqueta impressa · a enviar"],
  shipped: ["已发货", "Enviado"],
  delivered: ["已签收", "Entregue"],
  cancelled: ["已取消", "Cancelado"],
  refunded: ["已退款", "Reembolsado"],
};

// 订单页阶段标签（退货为特殊筛选：有退货单的订单）
export const STAGE_TABS: [string, string, string][] = [
  ["", "全部", "Todos"],
  ["pending_invoice", "待开票", "Aguardando NF-e"],
  ["invoiced", "已开票", "NF-e emitida"],
  ["to_ship", "待发货", "A enviar"],
  ["shipped", "已发货", "Enviados"],
  ["delivered", "已签收", "Entregues"],
  ["returns", "退货", "Devoluções"],
];

export interface PipelineOrderLike {
  status: string;
  labelPrintedAt?: string | Date | null;
  invoices?: { status: string }[] | null;
  hasInvoice?: boolean;
}

export function hasIssuedInvoice(o: PipelineOrderLike): boolean {
  if (typeof o.hasInvoice === "boolean") return o.hasInvoice;
  return (o.invoices || []).some(i => i.status === "issued" || i.status === "corrected");
}

export function stageOf(o: PipelineOrderLike, skipInvoice = false): PipelineStage {
  if (o.status === "cancelled") return "cancelled";
  if (o.status === "refunded") return "refunded";
  if (o.status === "delivered") return "delivered";
  if (o.status === "shipped") return "shipped";
  if (o.status === "created") return "pending_payment";
  // paid：进入发货流水线
  if (o.labelPrintedAt) return "to_ship";
  if (skipInvoice || hasIssuedInvoice(o)) return "invoiced";
  return "pending_invoice";
}

// 状态机守卫：返回错误信息（中葡），null 表示允许
export function pipelineGuard(
  action: "invoice" | "printLabel" | "ship",
  o: PipelineOrderLike,
  skipInvoice = false,
): string | null {
  const stage = stageOf(o, skipInvoice);
  if (action === "invoice") {
    if (stage === "pending_payment") return "Pedido não pago, não pode emitir NF-e / 订单未付款，不能开票";
    if (["cancelled", "refunded"].includes(stage)) return "Pedido cancelado/reembolsado / 订单已取消或退款，不能开票";
    return null; // 已开票重复调用幂等返回原发票
  }
  if (action === "printLabel") {
    if (stage === "pending_payment") return "Pedido não pago / 订单未付款，不能打印面单";
    if (stage === "pending_invoice") return "Emita a NF-e antes de imprimir a etiqueta / 未开票不能打印面单，请先开具发票（或在订单页开启跳过开票）";
    if (["shipped", "delivered"].includes(stage)) return "Pedido já enviado / 订单已发货，不能再打单";
    if (["cancelled", "refunded"].includes(stage)) return "Pedido cancelado/reembolsado / 订单已取消或退款，不能打单";
    return null; // invoiced 可打单；to_ship 可重打
  }
  // ship
  if (stage === "pending_payment") return "Pedido não pago / 订单未付款，不能发货";
  if (stage === "pending_invoice") return "Emita a NF-e e imprima a etiqueta antes de enviar / 未开票不能发货，请先开票并打印面单";
  if (stage === "invoiced") return "Imprima a etiqueta antes de enviar / 面单未打印，不能发货，请先打印面单";
  if (["shipped", "delivered"].includes(stage)) return "Pedido já enviado / 订单已发货";
  if (["cancelled", "refunded"].includes(stage)) return "Pedido cancelado/reembolsado / 订单已取消或退款，不能发货";
  return null; // to_ship
}

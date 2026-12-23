// 退货原因/类型标准（中葡双语，CDC art.49）
export const RETURN_REASONS = [
  { code: "arrependimento", pt: "Arrependimento — 7 dias (CDC)", zh: "7天无理由（CDC）", freight: "seller" },
  { code: "qualidade", pt: "Problema de qualidade", zh: "质量问题", freight: "seller" },
  { code: "errado", pt: "Produto errado / trocado", zh: "发错货", freight: "seller" },
  { code: "danificado", pt: "Chegou danificado", zh: "破损/损坏", freight: "seller" },
  { code: "tamanho", pt: "Tamanho / cor não serviu", zh: "尺码/颜色不合适", freight: "seller" },
  { code: "nao_entregue", pt: "Não recebi / atraso", zh: "未收到/延迟", freight: "seller" },
  { code: "outro", pt: "Outro motivo", zh: "其他原因", freight: "seller" },
] as const;
export const RETURN_TYPES = [
  { code: "return_refund", pt: "Devolver e reembolsar", zh: "退货退款" },
  { code: "refund_only", pt: "Só reembolso (sem devolver)", zh: "仅退款（不退货）" },
] as const;
export function reasonLabel(code: string | null | undefined, zh: boolean) {
  const r = RETURN_REASONS.find(x => x.code === code);
  return r ? (zh ? r.zh : r.pt) : (zh ? "其他原因" : "Outro motivo");
}
export function typeLabel(code: string | null | undefined, zh: boolean) {
  const t = RETURN_TYPES.find(x => x.code === code);
  return t ? (zh ? t.zh : t.pt) : (zh ? "退货退款" : "Devolver e reembolsar");
}
export function refundDestinationLabel(refundMethod: string, paymentMethod: string, zh: boolean) {
  if (refundMethod === "wallet") return zh ? "顾客钱包余额" : "Crédito na carteira do cliente";
  const map: Record<string, [string, string]> = {
    pix: ["Pix (conta de origem)", "原 Pix 账户"],
    card: ["Cartão de crédito (estorno na fatura)", "信用卡原路退回（账单冲正）"],
    boleto: ["Conta bancária via Pix (boleto)", "银行账户 Pix 退回（boleto 订单）"],
  };
  const m = map[paymentMethod] || ["Forma original de pagamento", "原支付方式"];
  return zh ? m[1] : m[0];
}
// CDC 7天截止日（签收日起算）
export function returnDeadline(deliveredAt: Date | string | null | undefined) {
  if (!deliveredAt) return null;
  return new Date(new Date(deliveredAt).getTime() + 7 * 864e5);
}
export const CDC_COPY = {
  pt: "Devolução em até 7 dias após a entrega (CDC art. 49), com frete de retorno por nossa conta.",
  zh: "签收后7天内无理由退货（CDC 第49条），寄回运费由商家承担。",
};

import { DEFAULT_PIX_DISCOUNT_PERCENT, normalizePixDiscountPercent } from "./pixDiscount";
export const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
// Pix 价：percent 来自后台 pixDiscountPercent（默认10，0=不打折）；未传时按默认10兼容旧调用
export const pixPrice = (v: number, percent: unknown = DEFAULT_PIX_DISCOUNT_PERCENT) =>
  (Number(v) || 0) * (1 - normalizePixDiscountPercent(percent) / 100);
export function installments(v: number) {
  const n = v >= 300 ? 12 : v >= 150 ? 6 : v >= 60 ? 3 : 1;
  return { n, value: v / n };
}
// CEP 运费估算（演示规则，正式上线接 Correios/transportadora API 后替换）
export function freightByCep(cep: string, subtotal: number, freeShippingThreshold = 99) {
  if (freeShippingThreshold > 0 && subtotal >= freeShippingThreshold) return 0;
  const d = parseInt((cep || "0").replace(/\D/g, "").charAt(0) || "0");
  if (d <= 3) return 14.9; // SP/RJ/MG/ES
  if (d <= 6) return 19.9; // Sul/Centro-Oeste
  return 24.9; // Norte/Nordeste
}
export const parseJson = (s: string, fallback: any = []) => { try { return JSON.parse(s); } catch { return fallback; } };

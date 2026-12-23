// 免邮门槛：后台系统设置 freightFreeThreshold 为唯一口径（默认 99，填 0 关闭满额免邮）。
// 公告、产品页、购物车、政策、SEO 与结账运费共用，避免文案与实收不一致。
export const DEFAULT_FREE_SHIPPING_THRESHOLD = 99;

export function normalizeFreeShippingThreshold(value: unknown): number {
  if (value === null || value === undefined || String(value).trim() === "")
    return DEFAULT_FREE_SHIPPING_THRESHOLD;
  const n = Number(String(value).trim().replace(/^R\$\s*/i, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return DEFAULT_FREE_SHIPPING_THRESHOLD;
  return Math.round(n * 100) / 100;
}

export function freeShippingThresholdFromSettings(settings?: Record<string, string> | null): number {
  return normalizeFreeShippingThreshold(settings?.freightFreeThreshold);
}

export function formatFreeShippingThreshold(value: unknown): string {
  const n = normalizeFreeShippingThreshold(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

export function freeShippingLabel(value: unknown, zh: boolean): string {
  const n = normalizeFreeShippingThreshold(value);
  if (n <= 0) return zh ? "运费结账页按 CEP 计算" : "Frete calculado pelo CEP no checkout";
  return zh ? `满R$${formatFreeShippingThreshold(n)}免邮`
    : `Frete grátis acima de R$ ${formatFreeShippingThreshold(n)}`;
}

// 把可编辑文案/旧模板中的 R$99 免邮说法同步为后台门槛；0 时去掉免邮宣称。
export function applyFreeShippingCopy(text: string, value: unknown, zh: boolean): string {
  const n = normalizeFreeShippingThreshold(value);
  let out = text || "";
  if (n > 0) {
    const v = formatFreeShippingThreshold(n);
    return out
      .replace(/满\s*R\$\s*\d+(?:[.,]\d+)?\s*免邮/g, `满R$${v}免邮`)
      .replace(/满\s*\d+(?:[.,]\d+)?\s*免邮/g, `满R$${v}免邮`)
      .replace(/frete grátis (?:em pedidos |em compras )?acima de R\$\s*\d+(?:[.,]\d+)?/gi,
        `frete grátis acima de R$ ${v}`)
      .replace(/grátis em compras acima de R\$\s*\d+(?:[.,]\d+)?/gi,
        `grátis em compras acima de R$ ${v}`)
      .replace(/grátis acima de R\$\s*\d+(?:[.,]\d+)?/gi, `grátis acima de R$ ${v}`);
  }
  out = out
    .replace(/[，,·|｜]?\s*满\s*R\$\s*\d+(?:[.,]\d+)?\s*免邮/g, "")
    .replace(/[，,·|｜]?\s*frete grátis (?:em pedidos |em compras )?acima de R\$\s*\d+(?:[.,]\d+)?/gi, "")
    .replace(/[，,·|｜]?\s*grátis (?:em compras )?acima de R\$\s*\d+(?:[.,]\d+)?/gi, "")
    .replace(/\s*·\s*·\s*/g, " · ")
    .replace(/\s*·\s*$/g, "")
    .trim();
  return out || (zh ? "巴西全境发货" : "Enviamos para todo o Brasil");
}

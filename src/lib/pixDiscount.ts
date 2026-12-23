// Pix 折扣百分比：后台系统设置 pixDiscountPercent（默认 10，填 0 关闭）。
// 前台展示、购物车、结账页与服务端报价共用同一口径，避免界面价与实付价不一致。
export const DEFAULT_PIX_DISCOUNT_PERCENT = 10;

export function normalizePixDiscountPercent(value: unknown): number {
  if (value === null || value === undefined || String(value).trim() === "")
    return DEFAULT_PIX_DISCOUNT_PERCENT;
  const n = Number(String(value).trim().replace(/%$/, "").replace(",", "."));
  if (!Number.isFinite(n)) return DEFAULT_PIX_DISCOUNT_PERCENT;
  return Math.min(100, Math.max(0, n));
}

export function pixDiscountPercentFromSettings(settings?: Record<string, string> | null): number {
  return normalizePixDiscountPercent(settings?.pixDiscountPercent);
}

export function formatPixDiscountPercent(value: unknown): string {
  const n = normalizePixDiscountPercent(value);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace(/\.?0+$/, "");
}

// 中文习惯说法：10% 减价 = 9折；7.5% = 9.25折。0 时不展示折扣说法。
export function pixDiscountZhLabel(value: unknown): string {
  const n = normalizePixDiscountPercent(value);
  if (n <= 0) return "Pix";
  const zhe = Math.round((10 - n / 10) * 100) / 100;
  return `Pix价（${Number.isInteger(zhe) ? zhe : String(zhe).replace(/\.?0+$/, "")}折）`;
}

export function pixDiscountPtLabel(value: unknown): string {
  const n = normalizePixDiscountPercent(value);
  return n > 0 ? `no Pix (-${formatPixDiscountPercent(n)}%)` : "no Pix";
}

// 公告栏等可编辑文案里常见的旧 Pix 折扣说法，同步为后台当前百分比；填 0 时去掉折扣宣称。
export function applyPixDiscountCopy(text: string, value: unknown, zh: boolean): string {
  const n = normalizePixDiscountPercent(value);
  const pct = formatPixDiscountPercent(n);
  let out = text || "";
  if (n > 0) {
    if (n !== DEFAULT_PIX_DISCOUNT_PERCENT) {
      out = out
        .replace(/Pix\s*付款\s*9\s*折/g, `Pix付款减${pct}%`)
        .replace(/Pix\s*9\s*折/g, `Pix减${pct}%`)
        .replace(/Pix\s*价（9折）/g, pixDiscountZhLabel(n));
    }
    out = out
      .replace(/(\d+(?:[.,]\d+)?)%\s*OFF\s+no\s+Pix/gi, `${pct}% OFF no Pix`)
      .replace(/Pix\s*-\s*\d+(?:[.,]\d+)?%/gi, `Pix -${pct}%`)
      .replace(/Pix\s+com\s+\d+(?:[.,]\d+)?%\s+de\s+desconto/gi, `Pix com ${pct}% de desconto`);
    return out;
  }
  out = out
    .replace(/Pix\s*付款\s*9\s*折\s*[·|｜]?\s*/g, "Pix付款 · ")
    .replace(/Pix\s*9\s*折\s*[·|｜]?\s*/g, "Pix · ")
    .replace(/\d+(?:[.,]\d+)?%\s*OFF\s+no\s+Pix\s*[·|｜]?\s*/gi, "Pix · ")
    .replace(/Pix\s*-\s*\d+(?:[.,]\d+)?%\s*[·|｜]?\s*/gi, "Pix · ")
    .replace(/Pix\s+com\s+\d+(?:[.,]\d+)?%\s+de\s+desconto/gi, "Pix")
    .replace(/\s*·\s*·\s*/g, " · ")
    .replace(/\s*·\s*$/g, "")
    .trim();
  return out || (zh ? "Pix · 巴西全境发货" : "Pix · Enviamos para todo o Brasil");
}

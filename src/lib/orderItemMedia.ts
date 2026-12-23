// 订单商品展示媒体：优先所选规格/颜色实物图，其次 SKU 图，最后商品主图。
// 订单接口共用，避免详情页与列表页图片口径不一致。
function parseJson(value: unknown, fallback: any) {
  if (!value) return fallback;
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

export function orderItemMedia(item: any) {
  const product = item?.product || {};
  const variant = item?.variant || {};
  const selected = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && value.trim()) selected.add(value.trim().toLowerCase());
  };

  add(item?.color);
  add(item?.size);
  // variantName 是下单快照，通常包含“规格 · 颜色”；拆开后也能匹配规格图。
  String(item?.variantName || "").split(/[·/|]/).forEach(add);
  for (const option of parseJson(variant.optionsJson, [])) {
    add(option?.valuePt);
    add(option?.valueZh);
  }

  let specImage = "";
  for (const dim of parseJson(product.specDimsJson, [])) {
    const hit = (dim?.values || []).find((value: any) =>
      value?.image && (selected.has(String(value.pt || "").trim().toLowerCase()) ||
        selected.has(String(value.zh || "").trim().toLowerCase())));
    if (hit?.image) { specImage = hit.image; break; }
  }

  return {
    slug: product.slug || null,
    imageUrl: specImage || variant.imageUrl || product.imageUrl || "/images/placeholder.svg",
  };
}

export const orderItemMediaInclude = {
  product: { select: { slug: true, imageUrl: true, specDimsJson: true } },
  variant: { select: { imageUrl: true, optionsJson: true } },
} as const;

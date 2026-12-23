// 活动保存校验（商家/代理共用）：flash 折扣率 ∈(0,0.9]，套装价>0 且须选商品，满减门槛/减额合理
export function validatePromotion(d: any): string | null {
  const type = d.type || "full_reduction";
  if (!["full_reduction", "flash", "bundle"].includes(type))
    return "Tipo de promoção inválido / 活动类型无效";
  const discount = parseFloat(d.discount || 0);
  const threshold = parseFloat(d.threshold || 0);
  const ids = Array.isArray(d.productIds) ? d.productIds
    : String(d.productIds || "").split(",").map((s: string) => s.trim()).filter(Boolean);
  if (type === "flash") {
    if (!(discount > 0 && discount <= 0.9))
      return "Desconto flash deve ser entre 0 e 0.9 (ex.: 0.2 = -20%) / 秒杀折扣率须在 (0, 0.9]，如 0.2 表示减20%";
    if (!ids.length) return "Selecione os produtos do flash / 秒杀活动须选择商品";
  }
  if (type === "bundle") {
    if (!(parseFloat(d.bundlePrice) > 0)) return "Preço do kit deve ser > 0 / 套装价须大于0";
    if (!ids.length) return "Selecione os produtos do kit / 套装活动须选择商品";
  }
  if (type === "full_reduction") {
    if (!(discount > 0)) return "Valor do desconto deve ser > 0 / 满减减额须大于0";
    if (!(threshold >= 0)) return "Valor mínimo inválido / 满减门槛无效";
  }
  const startsAt = d.startsAt ? new Date(d.startsAt) : null;
  const endsAt = d.endsAt ? new Date(d.endsAt) : null;
  if ((startsAt && isNaN(startsAt.getTime())) || (endsAt && isNaN(endsAt.getTime())))
    return "Datas inválidas / 活动日期无效";
  if (startsAt && endsAt && endsAt <= startsAt)
    return "Data final deve ser após o início / 结束时间须晚于开始时间";
  return null;
}

import { db, getSettings } from "./db";
import { freeShippingThresholdFromSettings } from "./freeShipping";
export const DEFAULT_FREIGHT = [
  { key: "correios-pac", namePt: "Correios PAC", nameZh: "Correios PAC 经济", freeAbove: 99, rules: [
    { cepFrom: 0, cepTo: 3, basePrice: 14.9, perKg: 4 }, { cepFrom: 4, cepTo: 6, basePrice: 19.9, perKg: 5 }, { cepFrom: 7, cepTo: 9, basePrice: 24.9, perKg: 7 }] },
  { key: "correios-sedex", namePt: "Correios SEDEX", nameZh: "Correios SEDEX 快递", freeAbove: 199, rules: [
    { cepFrom: 0, cepTo: 3, basePrice: 24.9, perKg: 7 }, { cepFrom: 4, cepTo: 6, basePrice: 32.9, perKg: 9 }, { cepFrom: 7, cepTo: 9, basePrice: 42.9, perKg: 12 }] },
  { key: "jadlog", namePt: "Jadlog", nameZh: "Jadlog 物流", freeAbove: 99, rules: [
    { cepFrom: 0, cepTo: 3, basePrice: 16.9, perKg: 4 }, { cepFrom: 4, cepTo: 9, basePrice: 23.9, perKg: 6 }] },
  { key: "loggi", namePt: "Loggi", nameZh: "Loggi 快速配送", freeAbove: 79, rules: [
    { cepFrom: 0, cepTo: 3, basePrice: 12.9, perKg: 3 }, { cepFrom: 4, cepTo: 9, basePrice: 21.9, perKg: 6 }] },
  { key: "frete-gratis", namePt: "Frete grátis", nameZh: "包邮（商家承担）", freeAbove: 0.01, rules: [{ cepFrom: 0, cepTo: 9, basePrice: 0, perKg: 0 }] },
  { key: "retirada", namePt: "Retirada na loja", nameZh: "到店自提", freeAbove: 0.01, rules: [{ cepFrom: 0, cepTo: 9, basePrice: 0, perKg: 0 }] },
];
export async function ensureFreightTemplates() {
  const n = await db.freightTemplate.count();
  if (n === 0) for (const t of DEFAULT_FREIGHT)
    await db.freightTemplate.create({ data: { key: t.key, namePt: t.namePt, nameZh: t.nameZh, freeAbove: t.freeAbove, rulesJson: JSON.stringify(t.rules) } });
  return db.freightTemplate.findMany({ where: { active: true } });
}
// 按模板分组算运费：同模板合并重量取一单运费，多模板相加；满额包邮按订单小计
export async function calcFreight(groups: { templateKey: string; weightGrams: number }[], cep: string, subtotal: number, isAgentOrder: boolean) {
  const templates = await ensureFreightTemplates();
  const threshold = freeShippingThresholdFromSettings(await getSettings().catch(() => ({} as Record<string,string>)));
  const d = parseInt((cep || "0").replace(/\D/g, "").charAt(0) || "0");
  let total = 0; let agentSubsidy = 0;
  for (const g of groups) {
    const t = templates.find(x => x.key === g.templateKey) || templates[0];
    if (!t) continue;
    // 后台免邮门槛统一覆盖普通物流模板；包邮/自提模板与代理专属门槛保持原规则
    const freeAbove = isAgentOrder && t.agentMode === "free_above" && t.agentFreeAbove > 0 ? t.agentFreeAbove
      : ["frete-gratis", "retirada"].includes(t.key) ? t.freeAbove : threshold;
    if (freeAbove > 0 && subtotal >= freeAbove) continue;
    let price: number;
    if (t.fixedPrice != null) price = t.fixedPrice;
    else {
      const rules = JSON.parse(t.rulesJson || "[]");
      const rule = rules.find((r: any) => d >= r.cepFrom && d <= r.cepTo) || rules[rules.length - 1] || { basePrice: 19.9, perKg: 5 };
      const kg = Math.max(1, Math.ceil((g.weightGrams || 300) / 1000));
      price = rule.basePrice + Math.max(0, kg - 1) * (rule.perKg || 0);
    }
    if (isAgentOrder && t.agentMode === "agent_subsidy") agentSubsidy += price; // 买家免邮，代理佣金补贴
    else total += price;
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { freight: r2(total), agentFreightSubsidy: r2(agentSubsidy) };
}

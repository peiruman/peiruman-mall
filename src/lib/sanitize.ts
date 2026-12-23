// 下发浏览器前剥离敏感字段：成本价永不下发；公开页不下发供货/限价/佣金；
// 代理页只保留本人等级供货价（agentPrice 改写为本人等级价），删其他等级价与原始限价，
// 另下发 floorPrice 供前端最低价校验：floorPrice = minSellPrice ?? 本人等级供货价，
// 与服务端 pricing.checkPrice 的限价口径一致（minPrice = minSellPrice ?? levelCost）。
// 注意：floorPrice 可能低于供货价（商家设了更低限价时），前端另做「低于供货价」亏损提醒。
import { levelCost } from "./pricing";
// agentPrices=全部代理的 SKU 售价表、orderCode=评价来源订单号、floorPrice=代理限价，均不得下发公开页
const DROP_PUBLIC = ["costPrice", "agentPrice", "agentPriceSilver", "agentPriceGold", "minSellPrice", "floorPrice", "commissionRate", "agentPrices", "orderCode"];
export function sanitizeForPublic<T>(obj: T): T {
  const clean = (v: any): any => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      const out: any = {};
      for (const [k, val] of Object.entries(v)) if (!DROP_PUBLIC.includes(k)) out[k] = clean(val);
      return out;
    }
    return v;
  };
  return clean(JSON.parse(JSON.stringify(obj)));
}
export function sanitizeForAgent<T>(obj: T, level?: string | null): T {
  const clean = (v: any): any => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      // 产品与 SKU 变体同形（都有 agentPrice/price/namePt），一并改写等级价并补 floorPrice
      const isProduct = "agentPrice" in v && "price" in v && ("namePt" in v || "slug" in v);
      const out: any = {};
      for (const [k, val] of Object.entries(v)) {
        if (k === "costPrice" || k === "agentPriceSilver" || k === "agentPriceGold" || k === "minSellPrice") continue;
        out[k] = clean(val);
      }
      if (isProduct) {
        const lvl = levelCost(v, level || "bronze");
        out.agentPrice = lvl;
        out.floorPrice = v.minSellPrice != null ? v.minSellPrice : lvl;
      }
      return out;
    }
    return v;
  };
  return clean(JSON.parse(JSON.stringify(obj)));
}

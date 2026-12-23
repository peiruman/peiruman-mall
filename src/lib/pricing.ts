// 价格体系 / 限价校验 / 权限 / 操作日志（参照有赞分销价格管控 + 云集等级价）
import { db } from "./db";

// 按代理等级取拿货价：gold→silver→bronze 逐级回退
export function levelCost(product: any, level?: string | null): number {
  if (level === "gold" && product.agentPriceGold != null) return product.agentPriceGold;
  if ((level === "gold" || level === "silver") && product.agentPriceSilver != null) return product.agentPriceSilver;
  return product.agentPrice;
}
// 商家限价：代理售价下限（未设限价时以拿货价为下限，防亏本倾销）
export function minPrice(product: any, level?: string | null): number {
  return product.minSellPrice != null ? product.minSellPrice : levelCost(product, level);
}
export function checkPrice(product: any, level: string | null | undefined, price: number, zh = false) {
  const floor = minPrice(product, level);
  if (!price || price <= 0) return { ok: false, floor, error: zh ? "价格必须大于 0" : "Preço inválido" };
  if (price < floor - 0.001)
    return { ok: false, floor, error: zh ? `低于商家限价 R$ ${floor.toFixed(2)}，不可设置` : `Abaixo do preço mínimo da loja: R$ ${floor.toFixed(2)}` };
  return { ok: true, floor, error: "" };
}
// 限时折扣生效价
export function effectivePrice(listing: any, now = new Date()): number {
  if (listing.promoPrice != null && (!listing.promoStart || new Date(listing.promoStart) <= now) && (!listing.promoEnd || new Date(listing.promoEnd) >= now))
    return listing.promoPrice;
  return listing.sellPrice;
}
export async function logPrice(agentId: string, productId: string, oldPrice: number, newPrice: number, source = "manual") {
  if (Math.abs(oldPrice - newPrice) < 0.001) return;
  await db.priceHistory.create({ data: { agentId, productId, oldPrice, newPrice, source } }).catch(() => {});
}
export async function logOp(user: any, action: string, detail = "") {
  await db.operationLog.create({ data: { actorId: user?.id || null, actorRole: user?.role || "", actorName: user?.name || user?.email || "", action, detail } }).catch(() => {});
}
// 商家子账号角色权限点
export const PERMISSIONS = [
  ["products", "产品管理", "Produtos"], ["orders", "订单管理", "Pedidos"], ["agents", "代理管理", "Revendedores"],
  ["pricing", "价格体系", "Preços"], ["marketing", "营销活动", "Marketing"], ["finance", "财务对账", "Financeiro"],
  ["homepage", "首页装修", "Página inicial"], ["support", "客服售后", "Atendimento"], ["settings", "系统设置", "Configurações"], ["system", "员工账号与日志", "Usuários e logs"],
] as const;
export const ROLE_PERMISSIONS: Record<string, string[]> = {
  super: PERMISSIONS.map(p => p[0]),
  operator: ["products", "orders", "agents", "homepage", "support"],
  marketing: ["marketing", "homepage", "products"],
  finance: ["finance", "orders"],
  support: ["support", "orders"],
};
export const ROLE_LABELS: Record<string, string> = {
  super: "超级管理员（老板）", operator: "运营（上传产品/订单/代理）",
  marketing: "营销（活动/素材/产品）", finance: "财务（对账/提现）", support: "客服（订单/售后/评价）",
};
// 动作级权限（R-A07）：批量/资金类动作在模块权限之外再分动作授权，服务端逐动作校验。
// 存储：与模块权限同在 permissionsJson 追加项里（action:xxx），员工页可逐项勾选追加；
// 角色默认见 ROLE_ACTION_PERMISSIONS，超级管理员全有。默认从严：
// 批量确认收款/提现审核=财务，批量删除=无角色默认（仅超管或单独授权），退款=财务+客服。
export const ACTION_PERMISSIONS = [
  ["action:bulkConfirmPaid", "批量确认收款", "Confirmar pagamentos em lote"],
  ["action:bulkDelete", "批量删除（订单/商品）", "Excluir em lote"],
  ["action:bulkCancel", "批量取消订单", "Cancelar pedidos em lote"],
  ["action:refund", "退款执行（单笔/批量）", "Executar reembolso"],
  ["action:bulkPrice", "批量改价", "Reajuste de preços em massa"],
  ["action:withdrawalReview", "提现审核（单笔/批量）", "Revisar saques"],
] as const;
export const ROLE_ACTION_PERMISSIONS: Record<string, string[]> = {
  super: ACTION_PERMISSIONS.map(p => p[0]),
  operator: ["action:bulkCancel", "action:bulkPrice"],
  marketing: ["action:bulkPrice"],
  finance: ["action:bulkConfirmPaid", "action:bulkCancel", "action:refund", "action:withdrawalReview"],
  support: ["action:bulkCancel", "action:refund"],
};
export function hasPermission(user: any, perm: string): boolean {
  if (!user || user.role !== "admin") return false;
  if (!user.adminRole || user.adminRole === "super") return true;
  let extra: string[] = [];
  try { extra = JSON.parse(user.permissionsJson || "[]"); } catch {}
  if (perm.startsWith("action:"))
    return (ROLE_ACTION_PERMISSIONS[user.adminRole] || []).includes(perm) || extra.includes(perm);
  return (ROLE_PERMISSIONS[user.adminRole] || []).includes(perm) || extra.includes(perm);
}
export const actionPermLabel = (perm: string) =>
  ACTION_PERMISSIONS.find(p => p[0] === perm)?.[1] || perm;
export const CHANNELS = ["whatsapp", "instagram", "facebook", "tiktok", "google", "direct"] as const;
export function channelLabel(c: string, zh: boolean) {
  const map: Record<string, [string, string]> = {
    whatsapp: ["WhatsApp", "WhatsApp"], instagram: ["Instagram", "Instagram"], facebook: ["Facebook", "Facebook"],
    tiktok: ["TikTok", "TikTok"], google: ["Google", "Google"], direct: [zh ? "直接访问" : "Direto", "Direto"],
  };
  return map[c]?.[0] || c;
}
// 按日聚合（报表用）
export function bucketByDay(rows: { createdAt: Date | string }[], days: number) {
  const out: { date: string; count: number }[] = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 864e5);
    const key = d.toISOString().slice(0, 10);
    out.push({ date: key.slice(5), count: rows.filter(r => new Date(r.createdAt).toISOString().slice(0, 10) === key).length });
  }
  return out;
}

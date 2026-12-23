// 物流：物流商跟踪链接 + Correios API 对接（配置密钥后真实同步，无密钥手动/演示轨迹并标注）
import { notifyCustomer } from "./notify";
import { db, getSettings } from "@/lib/db";

export const CARRIERS = [
  { id: "correios", namePt: "Correios", nameZh: "巴西邮政 Correios",
    template: "https://rastreamento.correios.com.br/app/index.php?objetos={code}" },
  { id: "loggi", namePt: "Loggi", nameZh: "Loggi",
    template: "https://www.loggi.com/rastreador/{code}" },
  { id: "jadlog", namePt: "Jadlog", nameZh: "Jadlog",
    template: "https://www.jadlog.com.br/siteInstitucional/tracking.jad?cte={code}" },
  { id: "total", namePt: "Total Express", nameZh: "Total Express",
    template: "https://tracking.totalexpress.com.br/{code}" },
  { id: "azul", namePt: "Azul Cargo Express", nameZh: "Azul Cargo 航空货运",
    template: "https://www.azulcargoexpress.com.br/Rastreio" },
  { id: "kangu", namePt: "Kangu", nameZh: "Kangu",
    template: "https://www.kangu.com.br/rastreio" },
  { id: "outra", namePt: "Outra transportadora", nameZh: "其他物流", template: "" },
];
export const carrierName = (id?: string | null, zh = false) =>
  CARRIERS.find(c => c.id === id)?.[zh ? "nameZh" : "namePt"] || id || "Correios";

// 各物流商后台配置键（siteSetting）：carrier_<id>_enabled/account/apiKey/template，密钥只写不回显
export const carrierKeys = (id: string) =>
  [`carrier_${id}_enabled`, `carrier_${id}_account`, `carrier_${id}_apiKey`, `carrier_${id}_template`];
export const ALL_CARRIER_KEYS = CARRIERS.flatMap(c => carrierKeys(c.id));

// 发货后自动生成跟踪链接：优先后台自定义模板（{code} 占位），否则用内置默认模板
export function trackingUrlFor(carrier: string | null | undefined, code: string, customTemplate?: string) {
  const tpl = (customTemplate || "").trim() ||
    CARRIERS.find(c => c.id === carrier)?.template ||
    CARRIERS[0].template;
  if (!tpl) return "";
  return tpl.replaceAll("{code}", encodeURIComponent(code.trim()));
}
export async function resolveTrackingUrl(carrier: string | null | undefined, code: string) {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  return trackingUrlFor(carrier, code, carrier ? s[`carrier_${carrier}_template`] : "");
}
// 某物流商是否已填账号/API（未填=手动单号+追踪链接模式，界面标注）
export async function carrierApiConfigured(id: string) {
  if (id === "correios") return correiosConfigured();
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  return s[`carrier_${id}_enabled`] === "1" && !!(s[`carrier_${id}_account`] || s[`carrier_${id}_apiKey`]);
}

// Correios 配置：后台「支付与物流」填写或 .env 预留（CORREIOS_*），密钥不回显
export async function correiosConfig() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  return {
    user: s.correiosUser || process.env.CORREIOS_USER || "",
    password: s.correiosPassword || process.env.CORREIOS_PASSWORD || "",
    contract: s.correiosContract || process.env.CORREIOS_CONTRACT || "",
    card: s.correiosCard || process.env.CORREIOS_CARD || "",
    enabled: (s.correiosEnabled || process.env.CORREIOS_ENABLED || "") === "1",
  };
}
export async function correiosConfigured() {
  const c = await correiosConfig();
  return c.enabled && !!(c.user && c.password);
}

// Correios SRO API：先用账号/密码换 token，再查轨迹（需 Correios 企业合同开通 API）
async function correiosToken(cfg: any) {
  const res = await fetch("https://api.correios.com.br/token/v1/autentica/contrato", {
    method: "POST",
    headers: { "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${cfg.user}:${cfg.password}`).toString("base64") },
    body: JSON.stringify({ numero: cfg.contract }),
  });
  if (!res.ok) throw new Error(`Correios token ${res.status}`);
  const d = await res.json();
  return d.token as string;
}
const mapStatus = (desc: string) =>
  /entregue/i.test(desc) ? "delivered" : /saiu para entrega/i.test(desc) ? "out_for_delivery"
  : /postado|coletado/i.test(desc) ? "posted" : "in_transit";

// 同步单个订单轨迹：有密钥走 Correios API；无密钥返回 demo 标注（不编造真实轨迹入库）
export async function syncTracking(orderId: string) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order?.trackingCode) return { ok: false, error: "Sem código de rastreio / 订单无物流单号" };
  if (order.carrier && order.carrier !== "correios") {
    const configured = await carrierApiConfigured(order.carrier);
    return { ok: true, demo: !configured, manual: true, synced: 0,
      message: configured
        ? `${carrierName(order.carrier, true)} 账号/API 已保存；轨迹自动同步需该物流商开通 API 后对接，当前为手动单号+官网追踪链接模式。`
        : `${carrierName(order.carrier, true)} 未填账号/API：手动单号+官网追踪链接模式。在后台「支付与物流」填该物流商账号/API 与追踪链接模板。` };
  }
  const cfg = await correiosConfig();
  if (!(cfg.enabled && cfg.user && cfg.password))
    return { ok: true, demo: true, synced: 0,
      message: "Correios API 未配置：当前为手动轨迹/演示模式。在后台「支付与物流」填 Correios 账号/密钥/合同号后自动同步真实轨迹。" };
  const token = await correiosToken(cfg);
  const res = await fetch(
    `https://api.correios.com.br/srorastro/v1/objetos/${encodeURIComponent(order.trackingCode)}?resultado=T`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return { ok: false, error: `Correios API ${res.status}` };
  const data = await res.json();
  const eventos = data?.objetos?.[0]?.eventos || [];
  let synced = 0;
  for (const ev of eventos) {
    const eventAt = new Date(ev.dtHrCriado || Date.now());
    const title = ev.descricao || "Atualização";
    const exists = await db.trackingEvent.findFirst({ where: { orderId, source: "correios", eventAt, titlePt: title } });
    if (exists) continue;
    await db.trackingEvent.create({ data: { orderId, status: mapStatus(title), titlePt: title,
      location: [ev.unidade?.endereco?.cidade, ev.unidade?.endereco?.uf].filter(Boolean).join("/"),
      source: "correios", eventAt } });
    synced++;
  }
  if (eventos.some((e: any) => mapStatus(e.descricao || "") === "delivered") && order.status === "shipped") {
    await db.order.update({ where: { id: orderId }, data: { status: "delivered", deliveredAt: new Date() } });
    notifyCustomer(order, "tplOrderDelivered").catch(() => {});
  }
  return { ok: true, demo: false, synced };
}

// 演示轨迹（明确标注 demo，仅发货后生成一条揽收演示，不冒充真实物流）
export async function addDemoTracking(orderId: string, city = "", carrierId = "correios") {
  const exists = await db.trackingEvent.count({ where: { orderId } });
  if (exists) return;
  const name = carrierName(carrierId);
  await db.trackingEvent.create({ data: { orderId, status: "posted", source: "demo",
    titlePt: `Objeto postado via ${name} (modo manual — acompanhe pelo link oficial da transportadora)`,
    titleZh: `已发货（${carrierName(carrierId, true)}，手动模式——点官网追踪链接看轨迹）`, location: city } });
}
export const TRACK_STATUS: Record<string, [string, string]> = {
  posted: ["已揽收", "Postado"], in_transit: ["运输中", "Em trânsito"],
  out_for_delivery: ["派送中", "Saiu para entrega"], delivered: ["已送达", "Entregue"],
  exception: ["异常", "Ocorrência"],
};

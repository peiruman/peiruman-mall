// NF-e 开票：Focus NFe 正式开票 / 演示双模式。
// 后台系统设置「NF-e 开票」填 Focus NFe Token（生产/测试分开）+ 开票 CNPJ 后走正式接口
// （A1 证书已上传 Focus NFe 平台，服务器不再需要证书文件）；未填 Token 时演示开票并明确标注，禁止冒充正式发票。
import { db, getSettings } from "./db";
import { plainSensitive, SENSITIVE_CONTEXTS } from "./fieldCrypto";
import { round2 } from "./money";
export interface NfeConfig {
  cnpj: string; ie: string; certConfigured: boolean; env: "production" | "homologation";
  autoIssue: boolean; configured: boolean; issuerName: string;
  cfopInState: string; cfopOutState: string; focusToken: string; csosn: string;
}
export async function nfeConfig(): Promise<NfeConfig> {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const cnpj = (s.nfeCnpj || s.cnpj || process.env.NFE_CNPJ || "").replace(/\D/g, "");
  const ie = s.nfeIe || process.env.NFE_IE || "";
  const certConfigured = !!(s.nfeCertConfigured === "1" || process.env.NFE_A1_CERT_PATH);
  const env = (s.nfeEnv || process.env.NFE_ENV || "homologation") === "production" ? "production" : "homologation";
  const focusToken = (env === "production"
    ? (s.focusNfeToken || process.env.FOCUS_NFE_TOKEN || "")
    : (s.focusNfeTokenHomologation || process.env.FOCUS_NFE_TOKEN_HOMOLOGATION || "")).trim();
  return { cnpj, ie, certConfigured, env, autoIssue: s.nfeAutoIssue === "1",
    configured: !!(focusToken && cnpj.length === 14),
    issuerName: s.companyName || s.storeName || "PEIRUMAN",
    cfopInState: s.nfeCfopInState || "5102", cfopOutState: s.nfeCfopOutState || "6102",
    focusToken, csosn: (s.nfeCsosn || "102").trim() };
}
const esc = (s: any) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const money = round2;

// ---- Focus NFe API v2（Basic auth：用户名=Token，密码为空）----
function focusBase(env: string) {
  return env === "production" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br";
}
async function focusFetch(cfg: NfeConfig, path: string, init: RequestInit = {}) {
  const res = await fetch(`${focusBase(cfg.env)}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${cfg.focusToken}:`).toString("base64"),
      ...(init.headers || {}) },
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { mensagem: text }; }
  return { status: res.status, ok: res.ok, data };
}
function focusError(action: string, status: number, data: any) {
  const msg = data?.mensagem || data?.mensagem_sefaz || data?.codigo || JSON.stringify(data || {}).slice(0, 300);
  return new Error(`Focus NFe ${action}失败（HTTP ${status}）：${msg} / Falha Focus NFe: ${msg}`);
}
// 发票记录里存 Focus ref（correctionNote 前缀），供查询/取消
export const focusRefOf = (inv: any) => {
  const m = String(inv?.correctionNote || "").match(/^Focus ref: ([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
};
// 查询 Focus 状态并同步到本地发票记录（授权后回填号码/访问键/XML）
export async function syncFocusInvoice(invoiceId: string) {
  const inv = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!inv || inv.demo) return inv;
  const ref = focusRefOf(inv);
  if (!ref) return inv;
  const cfg = await nfeConfig();
  if (!cfg.focusToken) return inv;
  const { ok, status, data } = await focusFetch(cfg, `/v2/nfe/${encodeURIComponent(ref)}`);
  if (!ok) throw focusError("查询", status, data);
  return applyFocusResult(inv, cfg, ref, data);
}
async function applyFocusResult(inv: any, cfg: NfeConfig, ref: string, data: any) {
  const st = String(data?.status || "");
  if (st === "autorizado") {
    let xml = inv.xmlData;
    if (data.caminho_xml_nota_fiscal) {
      try {
        const r = await fetch(`${focusBase(cfg.env)}${data.caminho_xml_nota_fiscal}`,
          { headers: { Authorization: "Basic " + Buffer.from(`${cfg.focusToken}:`).toString("base64") } });
        if (r.ok) xml = await r.text();
      } catch { /* XML 拉取失败不阻塞，Focus 平台仍可下载 */ }
    }
    const updated = await db.invoice.update({ where: { id: inv.id }, data: {
      status: "issued", number: data.numero ? String(data.numero) : inv.number,
      series: data.serie ? String(data.serie) : inv.series,
      accessKey: data.chave_nfe || inv.accessKey, xmlData: xml,
      correctionNote: `Focus ref: ${ref}`, issuedAt: inv.issuedAt || new Date() } });
    if (updated.accessKey)
      await db.order.update({ where: { id: inv.orderId }, data: { invoiceKey: updated.accessKey } }).catch(() => {});
    return updated;
  }
  if (st === "cancelado") {
    return db.invoice.update({ where: { id: inv.id }, data: { status: "cancelled", cancelledAt: new Date(),
      correctionNote: `Focus ref: ${ref} · ${data.mensagem_sefaz || "cancelado"}` } });
  }
  if (["erro_autorizacao", "denegado"].includes(st)) {
    return db.invoice.update({ where: { id: inv.id }, data: { status: "failed",
      correctionNote: `Focus ref: ${ref} · ${data.mensagem_sefaz || data.mensagem || st}` } });
  }
  // processando_autorizacao 等中间状态：保持 pending，稍后重查
  return inv;
}
// 正式发票取消：先调 Focus（SEFAZ 24h 内可取消），成功才改本地状态
export async function cancelFocusInvoice(inv: any, reason?: string) {
  const ref = focusRefOf(inv);
  if (!ref) return;
  const cfg = await nfeConfig();
  if (!cfg.focusToken) throw new Error("Focus NFe Token 未配置，无法取消正式发票 / Token Focus NFe não configurado");
  const justificativa = (reason || "Cancelamento solicitado pelo emitente").slice(0, 255);
  const { ok, status, data } = await focusFetch(cfg, `/v2/nfe/${encodeURIComponent(ref)}`,
    { method: "DELETE", body: JSON.stringify({ justificativa }) });
  if (!ok) throw focusError("取消", status, data);
}

export async function issueInvoice(orderId: string, opts: { issuerType?: string; agentCnpj?: string } = {}) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw new Error("Pedido não encontrado / 订单不存在");
  if (!["paid", "shipped", "delivered"].includes(order.status)) throw new Error("Pedido não pago / 订单未付款不能开票");
  const existed = await db.invoice.findFirst({ where: { orderId, status: "issued" } });
  if (existed) return existed;
  const cfg = await nfeConfig();
  const addr = JSON.parse(order.addressJson || "{}");
  const cfop = addr.uf && addr.uf !== (process.env.NFE_UF || "SP") ? cfg.cfopOutState : cfg.cfopInState;
  const items = [];
  for (const i of order.items) {
    const p = await db.product.findUnique({ where: { id: i.productId }, select: { ncm: true } });
    items.push({ name: i.name, variantName: i.variantName, skuCode: i.skuCode,
      ncm: (p?.ncm || "61091000").replace(/\D/g, ""), cfop, qty: i.qty,
      unitPrice: i.unitPrice, total: money(i.unitPrice * i.qty) });
  }
  const issuerType = opts.issuerType === "agent" ? "agent" : "headquarters";
  const doc = plainSensitive(order.document, SENSITIVE_CONTEXTS.orderDocument).replace(/\D/g, ""); // 订单证件密文解密（兼容明文）

  if (cfg.configured) {
    if (issuerType === "agent")
      throw new Error("代理主体开票需要代理自己的 Focus NFe Token，请改总部开票 / Emissão pelo revendedor exige token próprio");
    // 已有处理中/失败记录：先同步状态，授权了直接返回，失败则换 ref 重发
    const pending = await db.invoice.findFirst({ where: { orderId, demo: false, status: { in: ["pending", "failed"] } },
      orderBy: { createdAt: "desc" } });
    if (pending?.status === "pending") {
      const synced = await syncFocusInvoice(pending.id);
      if (synced && synced.status === "issued") return synced;
      if (synced && synced.status === "pending")
        throw new Error("NF-e 正在 SEFAZ 授权处理中，稍后在财务页点开票刷新状态 / NF-e em processamento na SEFAZ, tente novamente em instantes");
      // 同步后变 failed：落到下方换 ref 重发
    }
    const ref = `${order.code}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 50);
    if (doc.length !== 11 && doc.length !== 14)
      throw new Error("客户 CPF/CNPJ 无效，无法开 NF-e / CPF/CNPJ do cliente inválido");
    const now = new Date();
    const payload: any = {
      natureza_operacao: "Venda de mercadoria",
      data_emissao: now.toISOString(),
      data_entrada_saida: now.toISOString(),
      tipo_documento: 1, finalidade_emissao: 1,
      consumidor_final: 1, presenca_comprador: 2, // 2=internet
      cnpj_emitente: cfg.cnpj,
      nome_destinatario: order.customerName,
      ...(doc.length === 11 ? { cpf_destinatario: doc } : { cnpj_destinatario: doc }),
      indicador_inscricao_estadual_destinatario: 9, // 9=非纳税人
      logradouro_destinatario: addr.street || "", numero_destinatario: String(addr.number || "S/N"),
      complemento_destinatario: addr.complement || undefined,
      bairro_destinatario: addr.district || "", municipio_destinatario: addr.city || "",
      uf_destinatario: addr.uf || "", cep_destinatario: String(addr.cep || "").replace(/\D/g, ""),
      valor_frete: money(order.freight), valor_desconto: money(order.discount),
      valor_produtos: money(items.reduce((a, i) => a + i.total, 0)),
      valor_total: money(order.total),
      modalidade_frete: order.freight > 0 ? 0 : 9,
      items: items.map((i, idx) => ({
        numero_item: idx + 1, codigo_produto: i.skuCode || String(idx + 1),
        descricao: [i.name, i.variantName].filter(Boolean).join(" - ").slice(0, 120),
        cfop: i.cfop, codigo_ncm: i.ncm, unidade_comercial: "UN",
        quantidade_comercial: i.qty, valor_unitario_comercial: money(i.unitPrice),
        unidade_tributavel: "UN", quantidade_tributavel: i.qty,
        valor_unitario_tributavel: money(i.unitPrice), valor_bruto: i.total,
        icms_origem: 0, icms_situacao_tributaria: cfg.csosn,
        pis_situacao_tributaria: "07", cofins_situacao_tributaria: "07",
      })),
      formas_pagamento: [{ forma_pagamento: order.paymentMethod === "pix" ? "17"
        : order.paymentMethod === "card" ? "03" : order.paymentMethod === "boleto" ? "15" : "99",
        valor_pagamento: money(order.total) }],
    };
    const { ok, status, data } = await focusFetch(cfg, `/v2/nfe?ref=${encodeURIComponent(ref)}`,
      { method: "POST", body: JSON.stringify(payload) });
    if (!ok) throw focusError("开票", status, data); // 配置了正式 Token 就不降级演示，避免假发票
    const invoice = await db.invoice.create({ data: { orderId, number: null, accessKey: null,
      status: "pending", demo: false, issuerType, issuerCnpj: cfg.cnpj, issuerName: cfg.issuerName,
      customerName: order.customerName, customerDocument: doc || null, amount: order.total,
      itemsJson: JSON.stringify(items), cfop, correctionNote: `Focus ref: ${ref}` } });
    // SEFAZ 授权异步：短轮询等结果，超时保持 pending 由后台重查同步
    let current: any = await applyFocusResult(invoice, cfg, ref, data);
    for (let t = 0; t < 5 && current.status === "pending"; t++) {
      await new Promise(r => setTimeout(r, 4000));
      current = await syncFocusInvoice(invoice.id).catch(() => current);
    }
    if (current.status === "failed")
      throw new Error(`NF-e 被 SEFAZ 拒绝：${String(current.correctionNote || "").replace(/^Focus ref: \S+ · /, "")} / NF-e rejeitada pela SEFAZ`);
    if (current.status === "issued") await maybeCommissionReceipt(order, current.number, false);
    return current;
  }

  // 未配置 Focus Token：演示开票（明确标注无税务效力）
  const demo = true;
  const number = String(100000 + Math.floor(Math.random() * 899999));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- DEMONSTRAÇÃO - SEM VALOR FISCAL / 演示发票，无税务效力 -->\n<nfeProc><NFe><infNFe><ide><nNF>${number}</nNF><serie>1</serie><tpAmb>${cfg.env === "production" ? 1 : 2}</tpAmb></ide>` +
    `<emit><CNPJ>${esc(issuerType === "agent" ? opts.agentCnpj : cfg.cnpj)}</CNPJ><xNome>${esc(cfg.issuerName)}</xNome><IE>${esc(cfg.ie)}</IE></emit>` +
    `<dest><xNome>${esc(order.customerName)}</xNome><CPF_CNPJ>${esc(doc)}</CPF_CNPJ></dest>` +
    items.map(i => `<det><prod><xProd>${esc(i.name)}</xProd><NCM>${i.ncm}</NCM><CFOP>${i.cfop}</CFOP><qCom>${i.qty}</qCom><vUnCom>${i.unitPrice.toFixed(2)}</vUnCom><vProd>${i.total.toFixed(2)}</vProd></prod></det>`).join("") +
    `<total><vNF>${order.total.toFixed(2)}</vNF></total></infNFe></NFe></nfeProc>`;
  const invoice = await db.invoice.create({ data: { orderId, number, accessKey: null, status: "issued", demo,
    issuerType, issuerCnpj: issuerType === "agent" ? (opts.agentCnpj || null) : (cfg.cnpj || null), issuerName: cfg.issuerName,
    customerName: order.customerName, customerDocument: doc || null, amount: order.total,
    itemsJson: JSON.stringify(items), cfop, xmlData: xml, issuedAt: new Date() } });
  if (issuerType === "headquarters") await maybeCommissionReceipt(order, number, demo);
  return invoice;
}
// 个人代理代发：总部开 NF-e 给消费者 + 佣金 RPA 凭证
async function maybeCommissionReceipt(order: any, number: string | null, demo: boolean) {
  if (!order.agentSlug) return;
  const agent = await db.agentProfile.findUnique({ where: { slug: order.agentSlug } });
  if (!agent || agent.documentType !== "cpf") return;
  const comms = await db.commission.aggregate({ where: { orderId: order.id, agentId: agent.id, status: { not: "reversed" } }, _sum: { amount: true } });
  if ((comms._sum.amount || 0) > 0)
    await db.commissionReceipt.create({ data: { agentId: agent.id, orderId: order.id, period: new Date().toISOString().slice(0, 7),
      amount: money(comms._sum.amount || 0), note: `RPA 佣金凭证 · 订单 ${order.code} · NF-e ${number}${demo ? "（演示）" : ""}` } });
}
export async function maybeAutoIssue(orderId: string) {
  const cfg = await nfeConfig();
  if (!cfg.autoIssue) return null; // 默认关闭：后台 nfeAutoIssue=1 才在付款确认后自动开票
  return issueInvoice(orderId).catch(() => null);
}

// ---- 退款联动取消 NF-e ----
// 状态：cancelled 已取消 | cancel_failed 取消失败（订单页红色提示+重试）| cancel_overdue 超24h窗口（退货发票/人工）
export interface InvoiceCancelResult {
  status: "none" | "cancelled" | "cancel_failed" | "cancel_overdue" | "partial" | "pending";
  message: string; invoiceId?: string; number?: string | null;
}
const noteWithRef = (inv: any, text: string) => {
  const ref = focusRefOf(inv);
  return (ref ? `Focus ref: ${ref} · ${text}` : text).slice(0, 500);
};
async function invoiceCancelAlert(inv: any, orderCode: string, titleZh: string, bodyZh: string) {
  await db.notification.create({ data: { audience: "admin",
    titlePt: `NF-e: ação necessária ${orderCode}`, titleZh,
    bodyPt: `Pedido ${orderCode}, NF-e ${inv.number || inv.id}. Verifique na página de pedidos e tente novamente ou emita NF-e de devolução.`,
    bodyZh } }).catch(() => {});
  await db.operationLog.create({ data: { actorId: null, actorRole: "system", actorName: "system",
    action: "invoice.cancel.alert", detail: `${orderCode} NF-e ${inv.number || inv.id} ${bodyZh}`.slice(0, 500) } }).catch(() => {});
  console.error(`[invoice cancel] ⚠️ ${orderCode} NF-e ${inv.number || inv.id} ${bodyZh}`);
}
// 取消单张发票：演示票本地取消；正式票24h内调 Focus，超窗标记人工，失败标记 cancel_failed 留痕
export async function cancelOneInvoice(inv: any, reason: string, opts: { force?: boolean; orderCode?: string } = {}): Promise<InvoiceCancelResult> {
  const orderCode = opts.orderCode || inv.order?.code || inv.orderId;
  if (inv.status === "cancelled")
    return { status: "cancelled", message: "发票已取消", invoiceId: inv.id, number: inv.number };
  if (inv.demo) {
    await db.invoice.update({ where: { id: inv.id }, data: { status: "cancelled", cancelledAt: new Date(),
      correctionNote: noteWithRef(inv, `${reason}（演示发票本地取消，无税务效力）`) } });
    return { status: "cancelled", message: "演示发票已取消", invoiceId: inv.id, number: inv.number };
  }
  const issuedAt = inv.issuedAt ? new Date(inv.issuedAt).getTime() : new Date(inv.createdAt).getTime();
  if (!opts.force && Date.now() - issuedAt > 24 * 3600 * 1000) {
    const msg = "已超 NF-e 24小时取消窗口，不能直接取消：请开退货发票（NF-e de devolução）或联系会计人工处理";
    await db.invoice.update({ where: { id: inv.id }, data: { status: "cancel_overdue",
      correctionNote: noteWithRef(inv, msg) } });
    await invoiceCancelAlert(inv, orderCode, `发票超窗待处理 ${orderCode}`, msg);
    return { status: "cancel_overdue", message: msg, invoiceId: inv.id, number: inv.number };
  }
  try {
    await cancelFocusInvoice(inv, reason);
    await db.invoice.update({ where: { id: inv.id }, data: { status: "cancelled", cancelledAt: new Date(),
      correctionNote: noteWithRef(inv, reason) } });
    await db.operationLog.create({ data: { actorId: null, actorRole: "system", actorName: "system",
      action: "invoice.cancel.ok", detail: `${orderCode} NF-e ${inv.number || inv.id} ${reason}`.slice(0, 500) } }).catch(() => {});
    return { status: "cancelled", message: "NF-e 已取消", invoiceId: inv.id, number: inv.number };
  } catch (e: any) {
    const msg = `取消发票失败：${e?.message || e}。请在订单详情点「重试取消发票」，仍失败请开退货发票/联系会计`;
    await db.invoice.update({ where: { id: inv.id }, data: { status: "cancel_failed",
      correctionNote: noteWithRef(inv, msg) } }).catch(() => {});
    await invoiceCancelAlert(inv, orderCode, `取消发票失败 ${orderCode}`, msg);
    return { status: "cancel_failed", message: msg, invoiceId: inv.id, number: inv.number };
  }
}
// 退款成功后调用：未开票直接无需取消；部分退款不整票取消；全额退款自动取消已开票
export async function cancelInvoicesForRefund(orderId: string,
  opts: { reason?: string; fullRefund?: boolean } = {}): Promise<InvoiceCancelResult> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { code: true } }).catch(() => null);
  const orderCode = order?.code || orderId;
  const invoices = await db.invoice.findMany({ where: { orderId,
    status: { in: ["issued", "pending", "cancel_failed", "cancel_overdue"] } },
    orderBy: { createdAt: "desc" } });
  if (!invoices.length)
    return { status: "none", message: "未开票，无需取消发票" };
  if (opts.fullRefund === false)
    return { status: "partial", message: "部分退款不整票取消 NF-e：请按会计要求开退货/冲销发票，订单详情可手动处理",
      invoiceId: invoices[0].id, number: invoices[0].number };
  const reason = opts.reason || "Pedido reembolsado / 订单已退款，取消 NF-e";
  let worst: InvoiceCancelResult = { status: "cancelled", message: "NF-e 已取消" };
  for (let inv of invoices) {
    if (inv.status === "pending" && !inv.demo) { // 授权处理中：先同步，授权了再取消，未授权标记失败待重试
      const synced = await syncFocusInvoice(inv.id).catch(() => null);
      if (synced && synced.status === "issued") inv = synced;
      else if (synced && synced.status === "cancelled") continue;
      else {
        const msg = "NF-e 正在 SEFAZ 授权处理中，退款后请在订单详情点「重试取消发票」";
        await db.invoice.update({ where: { id: inv.id }, data: { status: "cancel_failed",
          correctionNote: noteWithRef(inv, msg) } }).catch(() => {});
        await invoiceCancelAlert(inv, orderCode, `发票待取消 ${orderCode}`, msg);
        worst = { status: "cancel_failed", message: msg, invoiceId: inv.id, number: inv.number };
        continue;
      }
    }
    const r = await cancelOneInvoice(inv, reason, { orderCode });
    if (r.status === "cancel_failed") worst = r;
    else if (r.status === "cancel_overdue" && worst.status !== "cancel_failed") worst = r;
    else if (worst.status === "cancelled") worst = r;
  }
  return worst;
}

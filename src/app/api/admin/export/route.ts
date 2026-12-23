import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";

// 商家后台 CSV 导出：GET /api/admin/export?type=orders|products|customers|agents
// - 必须是管理员且有对应权限点（与菜单 PERM_OF 一致：订单 orders / 产品 products /
//   客户 support / 代理 agents），超级管理员全通。
// - CSV 带 UTF-8 BOM、分号分隔（巴西 Excel 默认），上限 5000 行（按创建时间倒序取最新）。
// - 防公式注入：以 = + - @ 或制表符/回车开头的文本前加单引号（纯数字不加，金额保持可计算）。
// - 订单导出不含成本价列（不查 Product 关联，任何权限都拿不到成本）；
//   客户/订单/代理的 document（CPF/CNPJ）只留后4位脱敏，代理 Pix 键不导出。
export const dynamic = "force-dynamic";

const LIMIT = 5000;
const PERM_OF: Record<string, string> = {
  orders: "orders", products: "products", customers: "support", agents: "agents",
};

const esc = (v: any) => {
  let s = String(v ?? "");
  if (s && !/^-?\d+(\.\d+)?$/.test(s) && /^[=+\-@\t\r]/.test(s.trimStart())) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};
const money = (v: number | null | undefined) => (v == null ? "" : v.toFixed(2));
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : "");
const maskDoc = (doc: string | null | undefined, context: string = SENSITIVE_CONTEXTS.orderDocument) => {
  const d = plainSensitive(doc, context).replace(/\D/g, ""); // 先解密再脱敏，密文后4位无意义且不外泄
  if (!d) return "";
  return d.length > 4 ? `***${d.slice(-4)}` : "***";
};

async function buildRows(type: string): Promise<string[][]> {
  if (type === "orders") {
    const list = await db.order.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: LIMIT,
      include: { items: { select: { name: true, variantName: true, skuCode: true, color: true, size: true, qty: true, unitPrice: true } } } });
    const rows = [["codigo", "criado_em", "cliente", "email", "telefone", "documento_mascarado", "agente", "canal",
      "itens", "subtotal_brl", "frete_brl", "desconto_brl", "carteira_brl", "total_brl", "pagamento", "parcelas",
      "status_pagamento", "status", "cupom", "transportadora", "rastreio", "cep", "endereco", "numero",
      "complemento", "bairro", "cidade", "uf", "enviado_em", "entregue_em"]];
    for (const o of list) {
      let a: any = {}; try { a = JSON.parse(o.addressJson || "{}"); } catch {}
      rows.push([o.code, iso(o.createdAt), o.customerName, o.customerEmail, o.customerPhone || "",
        maskDoc(o.document, SENSITIVE_CONTEXTS.orderDocument), o.agentSlug || "", o.channel || "",
        o.items.map(i => `${i.name}${i.variantName ? ` (${i.variantName})` : ""} x${i.qty}`).join(" | "),
        money(o.subtotal), money(o.freight), money(o.discount), money(o.walletUsed), money(o.total),
        o.paymentMethod, String(o.installments), o.paymentStatus, o.status, o.couponCode || "",
        o.carrier || "", o.trackingCode || "", a.cep || "", a.street || "", a.number || "",
        a.complement || "", a.district || "", a.city || "", a.uf || "", iso(o.shippedAt), iso(o.deliveredAt)]);
    }
    return rows;
  }
  if (type === "products") {
    const list = await db.product.findMany({ orderBy: { createdAt: "desc" }, take: LIMIT,
      include: { category: { select: { slug: true, nameZh: true, namePt: true } } } });
    const rows = [["id", "slug", "nome_zh", "nome_pt", "categoria", "categoria_slug", "marca", "status", "ativo",
      "destaque", "preco_brl", "preco_comparacao_brl", "preco_agente_brl", "preco_agente_prata_brl",
      "preco_agente_ouro_brl", "preco_minimo_brl", "custo_brl", "comissao", "estoque", "vendas",
      "peso_g", "comprimento_cm", "largura_cm", "altura_cm", "frete_template", "ncm", "criado_em"]];
    for (const p of list) rows.push([p.id, p.slug, p.nameZh, p.namePt, p.category?.nameZh || "",
      p.category?.slug || "", p.brand, p.status, p.active ? "1" : "0", p.featured ? "1" : "0",
      money(p.price), money(p.compareAtPrice), money(p.agentPrice), money(p.agentPriceSilver),
      money(p.agentPriceGold), money(p.minSellPrice), money(p.costPrice), String(p.commissionRate),
      String(p.stock), String(p.salesCount), String(p.weightGrams), String(p.lengthCm),
      String(p.widthCm), String(p.heightCm), p.freightTemplate, p.ncm || "", iso(p.createdAt)]);
    return rows;
  }
  if (type === "customers") {
    // 注册买家（role=customer）；document 只留后4位。游客下单客户不在此列（见订单导出）。
    const list = await db.user.findMany({ where: { role: "customer" }, orderBy: { createdAt: "desc" }, take: LIMIT,
      select: { id: true, name: true, email: true, phone: true, document: true, documentType: true,
        emailVerifiedAt: true, createdAt: true, _count: { select: { orders: true } } } });
    const rows = [["id", "nome", "email", "telefone", "documento_mascarado", "tipo_documento",
      "email_verificado_em", "pedidos", "criado_em"]];
    for (const c of list) rows.push([c.id, c.name, c.email, c.phone || "", maskDoc(c.document, SENSITIVE_CONTEXTS.userDocument),
      c.documentType || "", iso(c.emailVerifiedAt), String(c._count.orders), iso(c.createdAt)]);
    return rows;
  }
  // agents
  const list = await db.agentProfile.findMany({ orderBy: { createdAt: "desc" }, take: LIMIT,
    include: { user: { select: { name: true, email: true, phone: true } },
      _count: { select: { listings: true } } } });
  const rows = [["id", "loja", "slug", "subdominio", "nome", "email", "telefone", "whatsapp", "nivel",
    "comissao", "status", "identidade", "documento_mascarado", "tipo_documento", "dominio_proprio",
    "status_dominio", "produtos_listados", "criado_em"]];
  for (const a of list) rows.push([a.id, a.storeName, a.slug, a.subdomain || "", a.user?.name || "",
    a.user?.email || "", a.user?.phone || "", a.whatsapp || "", a.level, String(a.commissionRate),
    a.status, a.identityStatus, maskDoc(a.document, SENSITIVE_CONTEXTS.agentDocument), a.documentType || "", a.customDomain || "",
    a.domainStatus, String(a._count.listings), iso(a.createdAt)]);
  return rows;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin")
    return NextResponse.json({ error: "Sem permissão / 未登录或非管理员" }, { status: 403 });
  const type = new URL(req.url).searchParams.get("type") || "";
  const perm = PERM_OF[type];
  if (!perm)
    return NextResponse.json({ error: "type inválido / type 须为 orders|products|customers|agents" }, { status: 400 });
  if (!hasPermission(user, perm))
    return NextResponse.json({ error: `Sem permissão / 无${perm}权限，不能导出${type}` }, { status: 403 });
  const rows = await buildRows(type);
  await logOp(user, "admin.export", `${type} n=${rows.length - 1}`);
  const csv = "\uFEFF" + rows.map(r => r.map(esc).join(";")).join("\n");
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="peiruman-${type}-${stamp}.csv"` } });
}

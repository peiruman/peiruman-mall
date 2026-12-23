import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { csvCell } from "@/lib/csv";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
// NF-e 发票字段导出 CSV：订单/客户 CPF-CNPJ/商品 NCM/金额，供开票 ERP 导入
export async function GET() {
 try {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance")) return new Response("Sem permissão", { status: 403 });
  await logOp(user, "admin.nfeExport", "NF-e CSV 导出（含客户证件）");
  const orders = await db.order.findMany({ where: { status: { in: ["paid", "shipped", "delivered"] } },
    select: { code: true, createdAt: true, customerName: true, document: true, customerEmail: true,
      addressJson: true, total: true, freight: true, invoiceKey: true,
      items: { select: { name: true, skuCode: true, qty: true, unitPrice: true, product: { select: { ncm: true } } } } },
    orderBy: { createdAt: "desc" }, take: 500 });
  const esc = csvCell; // 共用转义：含公式注入防护（见 lib/csv）
  const rows = [["pedido", "data", "cliente", "cpf_cnpj", "email", "cep", "cidade", "uf", "produto", "sku", "ncm", "qtd", "preco_unit", "total_pedido", "frete", "chave_nfe"]];
  for (const o of orders) {
    const addr = JSON.parse(o.addressJson || "{}");
    for (const i of o.items) rows.push([o.code, o.createdAt.toISOString().slice(0, 10), o.customerName, plainSensitive(o.document, SENSITIVE_CONTEXTS.orderDocument),
      o.customerEmail, addr.cep || "", addr.city || "", addr.uf || "", i.name, i.skuCode || "", i.product.ncm || "",
      String(i.qty), i.unitPrice.toFixed(2), o.total.toFixed(2), o.freight.toFixed(2), o.invoiceKey || ""]);
  }
  await logOp(user, "admin.nfe.export", `orders=${orders.length} rows=${rows.length - 1}`);
  return new Response("\uFEFF" + rows.map(r => r.map(esc).join(";")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=nfe-export.csv" } });
 } catch (e) { console.error("[nfe-export]", e); return new Response("Erro interno / 服务器错误，请稍后再试", { status: 500 }); }
}

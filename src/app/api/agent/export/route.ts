import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { csvCell } from "@/lib/csv";
export const dynamic = "force-dynamic";

// 代理数据导出 CSV：GET /api/agent/export?type=orders|commissions
// 只导出代理本人的数据（订单按 agentSlug 归因、佣金按 agentId）；管理员预览模式
// （role=admin）一律 403 只读拒绝，真实代理用代理账号登录后导出。
// 安全：字段逐个白名单挑选，绝不含成本价/供货价（costPrice/agentPrice*）、顾客
// CPF/CNPJ、完整地址、支付ID、IP/设备等敏感字段；CSV 带 BOM、分号分隔、
// 公式注入防护（= + - @ 开头加单引号，纯数字除外），单次上限 5000 行。
const MAX_ROWS = 5000;
const esc = csvCell; // 共用转义：trimStart 后公式注入防护（见 lib/csv）
const money = (n: number) => Number(n || 0).toFixed(2);
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : "");

async function handle(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Faça login / 请先登录", { status: 401 });
  if (user.role === "admin")
    return new Response("Modo de visualização do administrador: exportação desativada (somente leitura) / 管理员预览模式只读，导出已禁用，请用代理账号登录后导出", { status: 403 });
  if (user.role !== "agent" || !user.agentProfile)
    return new Response("Sem permissão / 无代理权限", { status: 403 });
  const agent = user.agentProfile;
  const type = new URL(req.url).searchParams.get("type") || "orders";
  if (type !== "orders" && type !== "commissions")
    return new Response("Tipo inválido: use type=orders ou type=commissions / 类型无效", { status: 400 });

  let rows: string[][];
  if (type === "orders") {
    const orders = await db.order.findMany({
      where: { agentSlug: agent.slug },
      orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: {
        code: true, createdAt: true, status: true, paymentStatus: true, paymentMethod: true,
        installments: true, subtotal: true, freight: true, discount: true, total: true,
        couponCode: true, channel: true, trackingCode: true, carrier: true,
        shippedAt: true, deliveredAt: true, customerName: true,
        items: { select: { name: true, variantName: true, color: true, size: true, skuCode: true, qty: true, unitPrice: true } },
        commissions: { where: { agentId: agent.id }, select: { amount: true, status: true } },
      },
    });
    rows = [["pedido", "criado_em", "status", "pagamento_status", "pagamento_metodo", "parcelas",
      "cliente", "itens", "subtotal_brl", "frete_brl", "desconto_brl", "total_brl",
      "cupom", "canal", "comissao_brl", "rastreio", "transportadora", "enviado_em", "entregue_em"]];
    for (const o of orders) {
      const items = o.items.map(i =>
        `${i.qty}x ${i.name}${i.variantName ? ` (${i.variantName})` : ""}${i.color ? ` · ${i.color}` : ""}${i.size ? ` · ${i.size}` : ""}${i.skuCode ? ` [${i.skuCode}]` : ""} @ ${money(i.unitPrice)}`
      ).join(" | ");
      const commission = o.commissions.filter(c => c.status !== "reversed").reduce((s, c) => s + c.amount, 0);
      rows.push([o.code, iso(o.createdAt), o.status, o.paymentStatus, o.paymentMethod, String(o.installments),
        o.customerName, items, money(o.subtotal), money(o.freight), money(o.discount), money(o.total),
        o.couponCode || "", o.channel || "", money(commission), o.trackingCode || "", o.carrier || "",
        iso(o.shippedAt), iso(o.deliveredAt)]);
    }
  } else {
    const commissions = await db.commission.findMany({
      where: { agentId: agent.id },
      orderBy: { createdAt: "desc" }, take: MAX_ROWS,
      select: {
        createdAt: true, type: true, amount: true, status: true, availableAt: true, note: true,
        order: { select: { code: true, total: true, status: true } },
      },
    });
    rows = [["criado_em", "pedido", "pedido_status", "pedido_total_brl", "tipo",
      "comissao_brl", "status", "disponivel_em", "observacao"]];
    for (const c of commissions) {
      rows.push([iso(c.createdAt), c.order.code, c.order.status, money(c.order.total), c.type,
        money(c.amount), c.status, iso(c.availableAt), c.note || ""]);
    }
  }

  const csv = "\uFEFF" + rows.map(r => r.map(esc).join(";")).join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = type === "orders" ? `peiruman-pedidos-${stamp}.csv` : `peiruman-comissoes-${stamp}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=${filename}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: Request) {
  try { return await handle(req); }
  catch (e) { console.error("[agent/export]", e); return new Response("Erro interno / 服务器错误，请稍后再试", { status: 500 }); }
}

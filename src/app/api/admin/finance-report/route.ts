// 平台利润报表：按日（默认近30天）/按月（默认近12月），JSON 或 CSV 导出。
// 权限：finance。CSV 用 lib/csv（BOM + 分号 + 公式注入防护），Excel 葡语环境可直接打开。
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { periodFinancials, PROFIT_NOTE, PROFIT_PENDING_LABEL } from "@/lib/financeReport";
import { csvText } from "@/lib/csv";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance"))
    return NextResponse.json({ error: "Sem permissão / 无财务权限" }, { status: 403 });
  const url = new URL(req.url);
  const granularity = url.searchParams.get("granularity") === "month" ? "month" : "day";
  const rawPeriods = parseInt(url.searchParams.get("periods") || "", 10);
  const periods = Math.min(granularity === "month" ? 36 : 366,
    Math.max(1, Number.isFinite(rawPeriods) ? rawPeriods : (granularity === "month" ? 12 : 30)));
  const rows = await periodFinancials(granularity, periods);
  await logOp(user, "admin.financeReport",
    `利润报表 ${granularity}×${periods}${url.searchParams.get("format") === "csv" ? " CSV导出" : ""}`);
  if (url.searchParams.get("format") === "csv") {
    const n2 = (v: number) => v.toFixed(2);
    const csv = csvText([
      ["periodo/期间", "pedidos_pagos/已付款订单", "vendas/销售额", "custo/商品成本",
       "comissao/代理佣金", "lucro/利润", "vendas_agentes/代理销售额", "vendas_loja/自营销售额",
       "reembolsos/退款单数", "valor_reembolsado/退款金额", "cobertura_custo/成本覆盖率%"],
      ...rows.map(r => [r.period, r.orders, n2(r.sales), n2(r.cost), n2(r.commission),
        r.profitDisplay === null ? PROFIT_PENDING_LABEL : n2(r.profitDisplay),
        n2(r.agentSales), n2(r.selfSales), r.refunds, n2(r.refundAmount),
        (r.costCoverage * 100).toFixed(1)]),
      [`# ${PROFIT_NOTE}`],
    ]);
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="peiruman-lucro-${granularity}-${rows[0]?.period || ""}_${rows[rows.length - 1]?.period || ""}.csv"` } });
  }
  // JSON 同样不下发未全覆盖期的利润数字（原始 profit 置 null，只留 profitDisplay 口径）
  return NextResponse.json({ ok: true, granularity, note: PROFIT_NOTE,
    rows: rows.map(r => ({ ...r, profit: r.profitDisplay })) });
}

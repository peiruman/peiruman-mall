import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { taxReport } from "@/lib/tax";
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance")) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const url = new URL(req.url);
  const month = url.searchParams.get("month") || new Date().toISOString().slice(0, 7);
  const r = await taxReport(month);
  await logOp(user, "admin.taxReport", `税务报表 ${month}${url.searchParams.get("format") === "csv" ? " CSV导出" : ""}`);
  if (url.searchParams.get("format") === "csv") {
    const csv = ["code,date,total,wallet_used,method,agent,invoice,invoice_demo",
      ...r.rows.map(x => [x.code, x.date, x.total, x.walletUsed, x.method, x.agent, x.invoice, x.invoiceDemo].join(",")),
      `# month=${r.month} gross=${r.gross.toFixed(2)} refunds=${r.refunds.toFixed(2)} net=${r.net.toFixed(2)} rate=${r.ratePercent}% estimated_tax=${r.estimatedTax.toFixed(2)}`].join("\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="peiruman-tax-${month}.csv"` } });
  }
  return NextResponse.json({ ok: true, report: r });
}

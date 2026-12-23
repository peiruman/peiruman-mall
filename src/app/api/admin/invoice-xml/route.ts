import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
// NF-e XML 导出（商家财务权限）
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance"))
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") || "";
  const inv = await db.invoice.findUnique({ where: { id } });
  if (!inv?.xmlData) return NextResponse.json({ error: "XML não encontrado" }, { status: 404 });
  return new NextResponse(inv.xmlData, { headers: { "Content-Type": "application/xml",
    "Content-Disposition": `attachment; filename="nfe-${inv.number || inv.id}.xml"` } });
}

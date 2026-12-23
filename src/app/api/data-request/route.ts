import { NextResponse } from "next/server";
import { db } from "@/lib/db";
// LGPD 数据权利申请：查阅/更正/删除
export async function POST(req: Request) {
  const b = await req.json();
  if (!String(b.email || "").includes("@")) return NextResponse.json({ error: "E-mail inválido" }, { status: 400 });
  const r = await db.dataRequest.create({ data: { type: ["access", "correct", "delete"].includes(b.type) ? b.type : "delete",
    name: String(b.name || ""), email: String(b.email).toLowerCase(), detail: String(b.detail || "").slice(0, 500) } });
  return NextResponse.json({ ok: true, id: r.id });
}

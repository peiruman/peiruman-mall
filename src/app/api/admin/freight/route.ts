import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { ensureFreightTemplates } from "@/lib/freight";
export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "settings")) return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  return NextResponse.json({ templates: await ensureFreightTemplates() });
}
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "settings")) return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "delete") {
    const found = b.id ? await db.freightTemplate.findUnique({ where: { id: b.id } }) : null;
    if (!found) return NextResponse.json({ error: "模板不存在 / Modelo não encontrado" }, { status: 404 });
    await db.freightTemplate.delete({ where: { id: b.id } }); return NextResponse.json({ ok: true });
  }
  const data = { key: String(b.key || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
    namePt: b.namePt || b.key, nameZh: b.nameZh || b.key,
    freeAbove: parseFloat(b.freeAbove) || 0, fixedPrice: b.fixedPrice === "" || b.fixedPrice == null ? null : parseFloat(b.fixedPrice),
    rulesJson: JSON.stringify(b.rules || []), agentMode: b.agentMode || "buyer",
    agentFreeAbove: parseFloat(b.agentFreeAbove) || 0, active: b.active !== false };
  if (!/^[a-z0-9][a-z0-9-]*$/.test(data.key)) return NextResponse.json({ error: "key 只能用小写字母/数字/连字符" }, { status: 400 });
  const nums = [data.freeAbove, data.agentFreeAbove, ...(data.fixedPrice == null ? [] : [data.fixedPrice])];
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return NextResponse.json({ error: "金额不能为负数" }, { status: 400 });
  const rules = Array.isArray(b.rules) ? b.rules : [];
  for (const r of rules) {
    const vals = [r?.cepStart, r?.cepEnd, r?.firstKg, r?.extraKg, r?.price].filter((v) => v !== undefined && v !== null && v !== "");
    if (vals.some((v) => !Number.isFinite(parseFloat(v)) || parseFloat(v) < 0)) return NextResponse.json({ error: "运费规则数值不能为负" }, { status: 400 });
  }
  const t = b.id ? await db.freightTemplate.update({ where: { id: b.id }, data })
    : await db.freightTemplate.upsert({ where: { key: data.key }, update: data, create: data });
  return NextResponse.json({ ok: true, template: t });
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
// 产品 CSV 批量导入：表头 slug,namePt,nameZh,price,agentPrice,costPrice,stock,categorySlug,imageUrl
// 按 slug upsert，逐行校验并返回错误行报告（不整批失败）
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "products")) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const { csv } = await req.json();
  const lines = String(csv || "").split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return NextResponse.json({ error: "CSV vazio / CSV 为空" }, { status: 400 });
  const head = lines[0].split(",").map(h => h.trim());
  const need = ["slug", "namePt", "price", "agentPrice"];
  if (!need.every(n => head.includes(n))) return NextResponse.json({ error: `Cabeçalho deve conter ${need.join(",")} / 表头缺少必填列` }, { status: 400 });
  let created = 0, updated = 0; const errors: string[] = [];
  for (let i = 1; i < lines.length && i <= 500; i++) {
    const cells = lines[i].split(",").map(c => c.trim().replace(/^"|"$/g, ""));
    const row: any = Object.fromEntries(head.map((h, j) => [h, cells[j] || ""]));
    const price = parseFloat(row.price), agentPrice = parseFloat(row.agentPrice);
    if (!row.slug || !row.namePt || !(price > 0) || !(agentPrice > 0)) { errors.push(`Linha ${i + 1}: slug/nome/preço inválido`); continue; }
    const cat = row.categorySlug ? await db.category.findUnique({ where: { slug: row.categorySlug } }) : await db.category.findFirst();
    if (!cat) { errors.push(`Linha ${i + 1}: categoria não encontrada`); continue; }
    const data = { namePt: row.namePt, nameZh: row.nameZh || row.namePt, price, agentPrice,
      costPrice: parseFloat(row.costPrice) || 0, stock: parseInt(row.stock) || 0,
      imageUrl: row.imageUrl || "/images/placeholder.svg", categoryId: cat.id, active: true };
    const existed = await db.product.findUnique({ where: { slug: row.slug } });
    if (existed) { await db.product.update({ where: { slug: row.slug }, data }); updated++; }
    else { await db.product.create({ data: { slug: row.slug, ...data } }); created++; }
  }
  return NextResponse.json({ ok: true, created, updated, errors });
}

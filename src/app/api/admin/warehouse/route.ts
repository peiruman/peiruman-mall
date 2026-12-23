import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";

// 仓库管理：入库 / 手工出入库调整 / 盘点 / 预警阈值。
// 库存更新 + StockMovement 流水同事务；条件更新（stock=账面值）防并发覆盖；
// 校验整数、结果非负。权限 products（与 estoque 页一致）。
// action: inbound {qty>0} | adjust {delta!=0} | stocktake {counted>=0} | lowStock {lowStockAt}
// 目标二选一：variantId（SKU）或 productId（单规格商品级库存）。
export const dynamic = "force-dynamic";

const isInt = (n: any) => Number.isInteger(Number(n)) && String(n).trim() !== "";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "products"))
    return NextResponse.json({ error: "Sem permissão / 无产品管理权限" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b) return NextResponse.json({ error: "请求格式错误" }, { status: 400 });

  const action = String(b.action || "");
  const note = String(b.note || "").trim().slice(0, 200);
  const variantId = b.variantId ? String(b.variantId) : null;
  const productIdIn = b.productId ? String(b.productId) : null;
  if (!variantId && !productIdIn)
    return NextResponse.json({ error: "请选择 SKU / 商品" }, { status: 400 });

  // 解析目标并校验归属（variantId 与 productId 同时传时必须一致，防串单）
  let productId = productIdIn || "";
  let label = "";
  if (variantId) {
    const v = await db.productVariant.findUnique({ where: { id: variantId }, include: { product: { select: { nameZh: true } } } });
    if (!v) return NextResponse.json({ error: "SKU 不存在" }, { status: 404 });
    if (productIdIn && productIdIn !== v.productId)
      return NextResponse.json({ error: "SKU 与商品不匹配" }, { status: 400 });
    productId = v.productId;
    label = `${v.skuCode} ${v.product.nameZh} ${v.nameZh}`;
  } else {
    const p = await db.product.findUnique({ where: { id: productId }, select: { id: true, nameZh: true } });
    if (!p) return NextResponse.json({ error: "商品不存在" }, { status: 404 });
    label = p.nameZh;
  }

  // 预警阈值：仅 SKU 有 lowStockAt 字段（单规格商品固定 10，无字段可改）
  if (action === "lowStock") {
    if (!variantId) return NextResponse.json({ error: "单规格商品预警线固定为 10，只有 SKU 可改预警阈值" }, { status: 400 });
    if (!isInt(b.lowStockAt) || Number(b.lowStockAt) < 0 || Number(b.lowStockAt) > 100000)
      return NextResponse.json({ error: "预警阈值须为 0~100000 的整数" }, { status: 400 });
    const lowStockAt = Number(b.lowStockAt);
    await db.productVariant.update({ where: { id: variantId }, data: { lowStockAt } });
    await logOp(user, "admin.warehouse.lowStock", `${label} 预警线=${lowStockAt}`);
    return NextResponse.json({ ok: true, lowStockAt, message: `${label} 预警线已设为 ${lowStockAt}` });
  }

  // 计算 delta / reason
  let delta = 0, reason = "", ref = note;
  if (action === "inbound") {
    if (!isInt(b.qty) || Number(b.qty) <= 0 || Number(b.qty) > 1000000)
      return NextResponse.json({ error: "入库数量须为正整数" }, { status: 400 });
    delta = Number(b.qty); reason = "inbound"; ref = note || "手工入库";
  } else if (action === "adjust") {
    if (!isInt(b.delta) || Number(b.delta) === 0 || Math.abs(Number(b.delta)) > 1000000)
      return NextResponse.json({ error: "调整数量须为非零整数（正=入库，负=出库）" }, { status: 400 });
    delta = Number(b.delta); reason = "manual"; ref = note || "手工调整";
  } else if (action === "stocktake") {
    if (!isInt(b.counted) || Number(b.counted) < 0 || Number(b.counted) > 10000000)
      return NextResponse.json({ error: "实盘数须为非负整数" }, { status: 400 });
    reason = "stocktake"; // delta 在事务内按账面计算
  } else {
    return NextResponse.json({ error: "未知操作" }, { status: 400 });
  }
  const counted = action === "stocktake" ? Number(b.counted) : null;

  try {
    const result = await db.$transaction(async (tx) => {
      const cur = variantId
        ? (await tx.productVariant.findUnique({ where: { id: variantId }, select: { stock: true } }))?.stock
        : (await tx.product.findUnique({ where: { id: productId }, select: { stock: true } }))?.stock;
      if (cur === undefined) throw new Error("NOT_FOUND");
      const d = counted !== null ? counted - cur : delta;
      const next = cur + d;
      if (next < 0) throw new Error("NEGATIVE");
      if (d === 0) return { before: cur, after: cur, delta: 0 };
      // 条件更新：账面值已被并发改动则整笔失败，不覆盖
      const upd = variantId
        ? await tx.productVariant.updateMany({ where: { id: variantId, stock: cur }, data: { stock: next } })
        : await tx.product.updateMany({ where: { id: productId, stock: cur }, data: { stock: next } });
      if (!upd.count) throw new Error("CONFLICT");
      if (variantId) { // 同步商品级库存 = 启用 SKU 合计（与 adjustStock 口径一致）
        const agg = await tx.productVariant.aggregate({ where: { productId, active: true }, _sum: { stock: true } });
        await tx.product.update({ where: { id: productId }, data: { stock: agg._sum.stock || 0 } });
      }
      await tx.stockMovement.create({
        data: {
          productId, variantId, delta: d, balanceAfter: next, reason,
          ref: counted !== null ? `盘点 账面${cur}→实盘${counted}${note ? ` · ${note}` : ""}` : ref,
        },
      });
      return { before: cur, after: next, delta: d };
    });
    const verb = action === "inbound" ? "入库" : action === "stocktake" ? "盘点" : "调整";
    await logOp(user, `admin.warehouse.${action}`,
      `${label} ${result.before}->${result.after} (${result.delta > 0 ? "+" : ""}${result.delta})${note ? ` ${note}` : ""}`);
    return NextResponse.json({
      ok: true, ...result,
      message: result.delta === 0
        ? `${label} 盘点无差异，库存仍为 ${result.after}`
        : `${label} ${verb}完成：${result.before} → ${result.after}（${result.delta > 0 ? "+" : ""}${result.delta}），已记流水`,
    });
  } catch (e: any) {
    if (e?.message === "NEGATIVE")
      return NextResponse.json({ error: "库存不足：调整后不能为负数" }, { status: 400 });
    if (e?.message === "CONFLICT")
      return NextResponse.json({ error: "库存刚被其他操作改动，请刷新后重试" }, { status: 409 });
    if (e?.message === "NOT_FOUND")
      return NextResponse.json({ error: "SKU / 商品不存在" }, { status: 404 });
    throw e;
  }
}

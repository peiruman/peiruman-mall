import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp, actionPermLabel } from "@/lib/pricing";

// 商品批量改价：选中商品按百分比/固定额调零售价(price)或供货价(agentPrice)。
// 同步调整该商品全部启用 SKU 的对应价（SKU 价参与结算，只改商品级不生效）；
// 调供货价时银/金等级供货价（已设置的）同幅调整，避免等级价倒挂。
// 全批事务：任一结果 <=0 整批拒绝，不做半批。权限 products（与 produtos 页一致）。
export const dynamic = "force-dynamic";

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "products"))
    return NextResponse.json({ error: "Sem permissão / 无产品管理权限" }, { status: 403 });
  // 动作级权限（R-A07）：批量改价在产品模块权限之外再单独授权，拒绝记审计
  if (!hasPermission(user, "action:bulkPrice")) {
    await logOp(user, "admin.permission.denied", "product.bulkPrice need=action:bulkPrice");
    return NextResponse.json({ error: `Sem permissão para esta ação / 无「${actionPermLabel("action:bulkPrice")}」动作权限，请超级管理员在员工子账号里单独授权`, code: "ACTION_PERMISSION_DENIED", perm: "action:bulkPrice" }, { status: 403 });
  }
  const b = await req.json().catch(() => null);
  if (!b) return NextResponse.json({ error: "请求格式错误" }, { status: 400 });

  const ids: string[] = [...new Set<string>((Array.isArray(b.ids) ? b.ids : []).map((x: any) => String(x)).filter(Boolean))].slice(0, 500);
  const field = b.field === "agentPrice" ? "agentPrice" : b.field === "price" ? "price" : "";
  const mode = b.mode === "percent" ? "percent" : b.mode === "fixed" ? "fixed" : "";
  const value = Number(b.value);
  if (!ids.length) return NextResponse.json({ error: "请先勾选商品" }, { status: 400 });
  if (!field || !mode) return NextResponse.json({ error: "请选择调价对象（零售价/供货价）与方式（百分比/固定额）" }, { status: 400 });
  if (!Number.isFinite(value) || value === 0)
    return NextResponse.json({ error: "调价数值不能为 0" }, { status: 400 });
  if (mode === "percent" && (value <= -90 || value > 500))
    return NextResponse.json({ error: "百分比须在 -90% ~ +500% 之间" }, { status: 400 });
  if (mode === "fixed" && Math.abs(value) > 100000)
    return NextResponse.json({ error: "固定额绝对值过大" }, { status: 400 });

  const apply = (old: number) => round2(mode === "percent" ? old * (1 + value / 100) : old + value);

  const products = await db.product.findMany({
    where: { id: { in: ids } },
    include: { variants: { where: { active: true } } },
  });
  if (!products.length) return NextResponse.json({ error: "所选商品不存在" }, { status: 404 });

  // 先全量试算，任一结果 <=0 整批拒绝并点名
  const bad: string[] = [];
  for (const p of products) {
    const vals = [apply(p[field]),
      ...(field === "agentPrice"
        ? [p.agentPriceSilver, p.agentPriceGold].filter((v): v is number => v != null).map(apply)
        : []),
      ...p.variants.flatMap(v => [apply(v[field]),
        ...(field === "agentPrice"
          ? [v.agentPriceSilver, v.agentPriceGold].filter((x): x is number => x != null).map(apply)
          : [])])];
    if (vals.some(v => !(v > 0))) bad.push(p.nameZh);
  }
  if (bad.length)
    return NextResponse.json({ error: `调价后价格须大于 0，以下商品不满足，整批未执行：${bad.slice(0, 5).join("、")}${bad.length > 5 ? ` 等 ${bad.length} 款` : ""}` }, { status: 400 });

  let variantCount = 0;
  await db.$transaction(async (tx) => {
    for (const p of products) {
      await tx.product.update({
        where: { id: p.id },
        data: field === "price"
          ? { price: apply(p.price) }
          : {
              agentPrice: apply(p.agentPrice),
              ...(p.agentPriceSilver != null ? { agentPriceSilver: apply(p.agentPriceSilver) } : {}),
              ...(p.agentPriceGold != null ? { agentPriceGold: apply(p.agentPriceGold) } : {}),
            },
      });
      for (const v of p.variants) {
        await tx.productVariant.update({
          where: { id: v.id },
          data: field === "price"
            ? { price: apply(v.price) }
            : {
                agentPrice: apply(v.agentPrice),
                ...(v.agentPriceSilver != null ? { agentPriceSilver: apply(v.agentPriceSilver) } : {}),
                ...(v.agentPriceGold != null ? { agentPriceGold: apply(v.agentPriceGold) } : {}),
              },
        });
        variantCount++;
      }
    }
  });

  const label = field === "price" ? "零售价" : "供货价";
  const how = mode === "percent" ? `${value > 0 ? "+" : ""}${value}%` : `${value > 0 ? "+" : ""}R$${value.toFixed(2)}`;
  await logOp(user, "admin.product.bulkPrice",
    `${label} ${how} 商品${products.length}款 SKU${variantCount}个 ids=${products.map(p => p.id).join(",").slice(0, 500)}`);
  return NextResponse.json({ ok: true, done: products.length, variants: variantCount, message: `已调${label} ${how}：商品 ${products.length} 款、SKU ${variantCount} 个` });
}

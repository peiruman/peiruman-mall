import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { blindIndex, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "agent"].includes(user.role)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (!q) return NextResponse.json({ results: [] });
  const contains = { contains: q };
  const isAdmin = user.role === "admin";
  const slug = user.agentProfile?.slug;
  // 管理员按权限点过滤：无 orders/products/agents 权限不搜对应数据，
  // 尤其无 agents 权限不得按代理证件号搜索/命中代理。代理只搜自己订单+产品。
  const canOrders = !isAdmin || hasPermission(user, "orders");
  const canProducts = !isAdmin || hasPermission(user, "products");
  const canAgents = isAdmin && hasPermission(user, "agents");
  const [orders, products, agents] = await Promise.all([
    canOrders ? db.order.findMany({ where: { ...(isAdmin ? {} : { agentSlug: slug || "__none__" }),
      OR: [{ code: contains }, { customerName: contains }, { customerEmail: contains }, { customerPhone: contains }, { trackingCode: contains }] },
      select: { code: true, customerName: true }, orderBy: { createdAt: "desc" }, take: 8 }) : Promise.resolve([]),
    canProducts ? db.product.findMany({ where: { OR: [{ namePt: contains }, { nameZh: contains }, { slug: contains }] },
      select: { namePt: true, nameZh: true }, take: 8 }) : Promise.resolve([]),
    // 证件已加密：完整 CPF/CNPJ（11/14 位）走盲索引精确命中，部分号码不再模糊搜（防枚举）
    canAgents ? db.agentProfile.findMany({ where: { OR: [{ storeName: contains }, { slug: contains },
      ...([11, 14].includes(q.replace(/\D/g, "").length)
        ? [{ documentBlindIndex: blindIndex(q, SENSITIVE_CONTEXTS.agentDocument) }, { document: q.replace(/\D/g, "") }] : [])] },
      select: { storeName: true, slug: true }, take: 8 }) : Promise.resolve([])]);
  const results = [
    ...orders.map(o => ({ type: "订单 Pedido", label: `${o.code} · ${o.customerName}`, href: isAdmin ? `/admin/pedidos?q=${o.code}` : `/agent/pedidos?q=${o.code}` })),
    ...products.map(p => ({ type: "产品 Produto", label: p.nameZh || p.namePt, href: isAdmin ? `/admin/produtos?q=${encodeURIComponent(p.namePt)}` : `/agent/produtos?q=${encodeURIComponent(p.namePt)}` })),
    ...agents.map(a => ({ type: "代理 Revendedor", label: `${a.storeName} · ${a.slug}`, href: `/admin/agentes?q=${a.slug}` }))];
  return NextResponse.json({ results });
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
// 后台服务端分页：?type=orders|products|agents|returns&page=1&pageSize=20&q=
// 按 type 分权（与菜单权限一致）+ 字段白名单：
// orders 不下发 document/addressJson/支付与设备指纹；products 的 costPrice 仅 super/finance；
// agents 需 agents 权限才可查（含 pixKey/document），无权限直接 403。
const PERM_OF: Record<string, string> = { orders: "orders", products: "products", agents: "agents", returns: "support" };
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const u = new URL(req.url);
  const type = u.searchParams.get("type") || "orders";
  const perm = PERM_OF[type];
  if (!perm) return NextResponse.json({ error: "type inválido" }, { status: 400 });
  if (!hasPermission(user, perm)) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const page = Math.max(1, parseInt(u.searchParams.get("page") || "1"));
  const pageSize = Math.min(100, Math.max(5, parseInt(u.searchParams.get("pageSize") || "20")));
  const q = (u.searchParams.get("q") || "").trim();
  const skip = (page - 1) * pageSize;
  const isSuper = !user.adminRole || user.adminRole === "super";
  const canSeeCost = isSuper || hasPermission(user, "finance");
  const models: any = {
    orders: [db.order, q ? { OR: [{ code: { contains: q } }, { customerEmail: { contains: q } }, { customerName: { contains: q } }] } : {},
      { id: true, code: true, userId: true, agentSlug: true, customerName: true, customerEmail: true, customerPhone: true,
        subtotal: true, freight: true, discount: true, total: true, paymentMethod: true, installments: true,
        paymentStatus: true, status: true, trackingCode: true, carrier: true, couponCode: true, channel: true,
        walletUsed: true, shippedAt: true, deliveredAt: true, createdAt: true }],
    products: [db.product, q ? { OR: [{ namePt: { contains: q } }, { nameZh: { contains: q } }, { slug: { contains: q } }] } : {},
      { id: true, slug: true, namePt: true, nameZh: true, price: true, compareAtPrice: true, agentPrice: true,
        agentPriceSilver: true, agentPriceGold: true, minSellPrice: true, commissionRate: true, stock: true,
        imageUrl: true, categoryId: true, active: true, featured: true, salesCount: true, status: true, brand: true,
        createdAt: true, ...(canSeeCost ? { costPrice: true } : {}) }],
    agents: [db.agentProfile, q ? { OR: [{ storeName: { contains: q } }, { slug: { contains: q } }] } : {},
      { id: true, userId: true, slug: true, subdomain: true, storeName: true, avatarUrl: true, template: true,
        level: true, commissionRate: true, status: true, pixKey: true, pixKeyStatus: true, document: true,
        documentType: true, identityStatus: true, faceStatus: true, customDomain: true, domainStatus: true,
        sslStatus: true, invitedById: true, inviteCode: true, whatsapp: true, penaltyStatus: true, plan: true,
        riskScore: true, createdAt: true }],
    returns: [db.returnRequest, q ? { OR: [{ code: { contains: q } }, { customerEmail: { contains: q } }] } : {},
      { id: true, code: true, orderId: true, customerEmail: true, reason: true, reasonCode: true, returnType: true,
        refundedAt: true, refundAmount: true, refundMethod: true, status: true, rejectReason: true,
        trackingCode: true, agentSlug: true, resolution: true, exchangeStatus: true, createdAt: true, updatedAt: true }],
  };
  const [model, where, select] = models[type];
  const [total, rows] = await Promise.all([model.count({ where }),
    model.findMany({ where, select, orderBy: { createdAt: "desc" }, skip, take: pageSize })]);
  // 代理证件/Pix 解密后下发有权限的管理员（密文不下发前端）
  const outRows = type === "agents" ? rows.map((r: any) => ({ ...r,
    document: plainSensitive(r.document, SENSITIVE_CONTEXTS.agentDocument) || null,
    pixKey: plainSensitive(r.pixKey, SENSITIVE_CONTEXTS.agentPixKey) || null })) : rows;
  return NextResponse.json({ ok: true, type, page, pageSize, total, pages: Math.ceil(total / pageSize), rows: outRows });
}

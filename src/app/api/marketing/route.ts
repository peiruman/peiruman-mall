import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { shareLinks } from "@/lib/marketing";
import { guardCompliance } from "@/lib/compliance";

// 营销媒体：内容日历 CRUD + 分享素材包生成（商家/代理可用）
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "agent"))
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Troque sua senha para continuar / 请先修改密码", code: "MUST_CHANGE_PASSWORD" }, { status: 403 });
  const b = await req.json();
  try {
    switch (b.action) {
      case "schedule.create": {
        if (user.role === "agent" && (user.agentProfile?.status !== "approved" || user.agentProfile?.identityStatus !== "approved"))
          return NextResponse.json({ error: "Identidade pendente: conclua a verificação para publicar / 实名未通过，不能发布推广" }, { status: 403 });
        const guard = await guardCompliance({ texts: [b.title, b.contentPt, b.contentZh], scene: "schedule",
          actorRole: user.role, actorName: user.email, agentSlug: user.agentProfile?.slug });
        if (!guard.ok) return NextResponse.json({ error: guard.error, hits: guard.hits }, { status: 400 });
        const s = await db.contentSchedule.create({ data: {
          title: b.title, channel: b.channel, contentPt: b.contentPt || "", contentZh: b.contentZh || "",
          mediaUrl: b.mediaUrl || null, productId: b.productId || null,
          agentSlug: user.agentProfile?.slug || null, scheduledAt: new Date(b.scheduledAt) } });
        return NextResponse.json({ ok: true, schedule: s });
      }
      case "schedule.update": {
        const where = user.role === "agent" ? { id: b.id, agentSlug: user.agentProfile?.slug } : { id: b.id };
        const changed = await db.contentSchedule.updateMany({ where, data: { status: b.status } });
        if (!changed.count) return NextResponse.json({ error: "Não encontrado" }, { status: 404 }); break; }
      case "schedule.delete": {
        const where = user.role === "agent" ? { id: b.id, agentSlug: user.agentProfile?.slug } : { id: b.id };
        const changed = await db.contentSchedule.deleteMany({ where });
        if (!changed.count) return NextResponse.json({ error: "Não encontrado" }, { status: 404 }); break; }
      case "share-pack": { // 一键分享素材包：链接+文案+标签，带代理归因
        const p = b.productId ? await db.product.findUnique({ where: { id: b.productId } }) : null;
        const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://peiruman.com.br" : "http://localhost:3000");
        const text = b.text || (p ? `${p.namePt} na PEIRUMAN! 10% OFF no Pix 🛍️` : "PEIRUMAN — confira as ofertas!");
        const links = shareLinks({ siteUrl: site, productSlug: p?.slug, agentSlug: user.agentProfile?.slug, text });
        return NextResponse.json({ ok: true, links, text,
          note: "WhatsApp/Facebook 可直接点链接分享；Instagram/TikTok 请复制文案+下载素材在 App 内发布（平台无网页直发接口）。" });
      }
      default: return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) { return NextResponse.json({ error: e.message || "Erro" }, { status: 500 }); }
}

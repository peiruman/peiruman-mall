import { NextResponse } from "next/server";
import { db, getSettings } from "@/lib/db";
import { freeShippingThresholdFromSettings } from "@/lib/freeShipping";
import { getCurrentUser } from "@/lib/auth";
import { canAgentOperate, identityLockMessage } from "@/lib/identity";
import { aiGenerate, localProductDesc, localPromoCopy, localFaqReply } from "@/lib/ai";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin","agent"].includes(user.role)) return NextResponse.json({ error: "Sem permissão / 请先登录" }, { status: 403 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Troque sua senha para continuar / 请先修改密码", code: "MUST_CHANGE_PASSWORD" }, { status: 403 });
  // 代理须实名+人脸通过（canAgentOperate）才能用 AI，防未审核代理消耗 AI 额度
  if (user.role === "agent" && !canAgentOperate(user.agentProfile))
    return NextResponse.json({ error: identityLockMessage, code: "AGENT_NOT_APPROVED" }, { status: 403 });
  const b = await req.json();
  switch (b.action) {
    case "product-desc": {
      const fallback = localProductDesc(b.namePt || "Produto PEIRUMAN", b.nameZh || "PEIRUMAN 产品");
      const r = await aiGenerate(`Escreva descrição de produto de e-commerce brasileiro em português e chinês para: ${b.namePt}. Responda JSON {"pt":"...","zh":"..."}`, JSON.stringify(fallback));
      try { return NextResponse.json({ ok: true, ...JSON.parse(r.text), source: r.source }); }
      catch { return NextResponse.json({ ok: true, ...fallback, source: r.source }); }
    }
    case "promo-copy": {
      const fallback = localPromoCopy(b.namePt || "Produto PEIRUMAN");
      const r = await aiGenerate(`Crie 3 títulos, 1 legenda e 5 hashtags de TikTok Shop Brasil para: ${b.namePt}. Responda JSON {"titles":[],"caption":"","tags":[]}`, JSON.stringify(fallback));
      try { return NextResponse.json({ ok: true, ...JSON.parse(r.text), source: r.source }); }
      catch { return NextResponse.json({ ok: true, ...fallback, source: r.source }); }
    }
    case "faq": {
      const fallback = localFaqReply(b.question || "", freeShippingThresholdFromSettings(await getSettings().catch(() => ({} as Record<string,string>))));
      const r = await aiGenerate(`Você é suporte da loja PEIRUMAN (Brasil). Responda curto em português e chinês: ${b.question}`, fallback);
      return NextResponse.json({ ok: true, reply: r.text, source: r.source });
    }
    case "recommend": { // AI选品：按销量×佣金综合排序
      const products = await db.product.findMany({ where: { active: true } });
      const scored = products.map(p => ({ id:p.id, slug:p.slug, namePt:p.namePt, nameZh:p.nameZh, price:p.price, imageUrl:p.imageUrl, salesCount:p.salesCount, score: p.salesCount * (1 + p.commissionRate * 5) + (p.featured ? 50 : 0) }))
        .sort((a, b2) => b2.score - a.score).slice(0, 8);
      return NextResponse.json({ ok: true, products: scored, source: "sales-commission-model" });
    }
    default: return NextResponse.json({ error: "Ação desconhecida" }, { status: 400 });
  }
}

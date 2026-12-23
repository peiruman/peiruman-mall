import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { validSubdomain, mainDomain } from "@/lib/subdomain";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.agentProfile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Troque sua senha para continuar / 请先修改密码", code: "MUST_CHANGE_PASSWORD" }, { status: 403 });
  const agent = user.agentProfile;
  if (agent.status !== "approved" || agent.identityStatus !== "approved")
    return NextResponse.json({ error: "审核通过后自动开通三级域名 / Disponível após aprovação" }, { status: 403 });
  const sub = String((await req.json().catch(() => ({}))).subdomain || "").trim().toLowerCase();
  if (!validSubdomain(sub)) return NextResponse.json({ error: "前缀只能小写字母数字连字符，且不能用保留字 / Prefixo inválido ou reservado" }, { status: 400 });
  const dup = await db.agentProfile.findFirst({ where: { subdomain: sub, NOT: { id: agent.id } } });
  const dupSlug = await db.agentProfile.findFirst({ where: { slug: sub, NOT: { id: agent.id } } });
  if (dup || dupSlug) return NextResponse.json({ error: "该前缀已被占用 / Prefixo já em uso" }, { status: 409 });
  await db.agentProfile.update({ where: { id: agent.id }, data: { subdomain: sub } });
  return NextResponse.json({ ok: true, url: `https://${sub}.${mainDomain()}` });
}

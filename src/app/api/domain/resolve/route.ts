import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { mainDomain } from "@/lib/subdomain";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const host = (new URL(req.url).searchParams.get("host") || "").toLowerCase();
  const main = mainDomain();
  if (!host.endsWith("." + main)) return NextResponse.json({ ok: false });
  const sub = host.slice(0, -(main.length + 1));
  const a = await db.agentProfile.findFirst({ where: { OR: [{ subdomain: sub }, { slug: sub }], status: "approved", identityStatus: "approved" },
    select: { customDomain: true, domainStatus: true } });
  if (a?.customDomain && a.domainStatus === "approved") return NextResponse.json({ ok: true, redirect: `https://${a.customDomain}` });
  return NextResponse.json({ ok: false });
}

import { NextResponse } from "next/server";
import dns from "dns/promises";
import { db, getSettings } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
export const dynamic = "force-dynamic";

function cleanDomain(v: string) {
  return String(v || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
}
function validDomain(d: string) {
  return /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) && !d.includes("..");
}
async function saveSettings(data: Record<string, string>) {
  for (const [key, value] of Object.entries(data))
    await db.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

// 商家域名绑定：保存主域名/站点URL、DNS 解析检测、HTTPS 状态检测
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "settings")) return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const settings = await getSettings();

  if (b.action === "domain.save") {
    const domain = cleanDomain(b.domain);
    if (domain && !validDomain(domain))
      return NextResponse.json({ error: "域名格式不正确，如 www.peiruman.com.br" }, { status: 400 });
    const siteUrl = domain ? `https://${domain}` : "";
    await saveSettings({
      mainDomain: domain, siteUrl,
      serverIp: String(b.serverIp || "").trim(),
      cnameTarget: String(b.cnameTarget || "").trim().toLowerCase(),
    });
    return NextResponse.json({ ok: true, domain, siteUrl });
  }

  if (b.action === "domain.check") {
    const domain = cleanDomain(b.domain || settings.mainDomain || "");
    if (!validDomain(domain)) return NextResponse.json({ error: "请先填写正确的主域名" }, { status: 400 });
    const root = domain.replace(/^www\./, "");
    const result: any = { domain, root, a: [], aaaa: [], cname: [], wwwCname: [], https: null, checkedAt: new Date().toISOString() };
    const lookup = async (fn: () => Promise<any>) => { try { return await fn(); } catch { return []; } };
    result.a = await lookup(() => dns.resolve4(root));
    result.aaaa = await lookup(() => dns.resolve6(root));
    result.cname = await lookup(() => dns.resolveCname(root));
    if (domain.startsWith("www.")) result.wwwCname = await lookup(() => dns.resolveCname(domain));
    const serverIp = String(b.serverIp || settings.serverIp || "").trim();
    const cnameTarget = String(b.cnameTarget || settings.cnameTarget || "").trim().toLowerCase().replace(/\.$/, "");
    result.dnsOk = (serverIp ? result.a.includes(serverIp) : result.a.length > 0) ||
      (cnameTarget ? [...result.cname, ...result.wwwCname].some((c: string) => c.replace(/\.$/, "") === cnameTarget) : false);
    result.expected = { serverIp: serverIp || null, cnameTarget: cnameTarget || null };
    // HTTPS 检测（证书是否生效、站点是否可达）
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`https://${domain}/`, { method: "HEAD", redirect: "manual", signal: ctrl.signal });
      clearTimeout(timer);
      result.https = { ok: res.status < 500, status: res.status };
    } catch (e: any) {
      result.https = { ok: false, error: String(e?.cause?.code || e?.message || e).slice(0, 120) };
    }
    await saveSettings({
      domainDnsStatus: result.dnsOk ? "ok" : "pending",
      domainHttpsStatus: result.https.ok ? "active" : "pending",
      domainCheckedAt: result.checkedAt,
    });
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}

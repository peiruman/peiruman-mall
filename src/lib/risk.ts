// 刷单/自购识别 + 代理处罚
import crypto from "crypto";
import { db } from "./db";
import { plainSensitive, SENSITIVE_CONTEXTS } from "./fieldCrypto";
export const hashAccount = (v?: string | null) => v ? crypto.createHash("sha256").update(String(v).replace(/\D/g, "") || String(v).toLowerCase()).digest("hex").slice(0, 24) : null;
export async function assessOrderRisk(order: any, req: Request, body: any) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  const deviceId = String(body.deviceId || req.headers.get("x-device-id") || "").slice(0, 80) || null;
  const payHash = hashAccount(body.cardToken ? String(body.cardToken).slice(0, 16) : body.form?.document);
  const flags: string[] = []; let score = 0;
  if (order.agentSlug) {
    const agent = await db.agentProfile.findUnique({ where: { slug: order.agentSlug }, include: { user: true } });
    if (agent) {
      const email = String(order.customerEmail || "").toLowerCase();
      const doc = plainSensitive(order.document, SENSITIVE_CONTEXTS.orderDocument).replace(/\D/g, "");
      if (email === agent.user.email.toLowerCase() || (doc && doc === plainSensitive(agent.document, SENSITIVE_CONTEXTS.agentDocument))) { flags.push("self_purchase"); score += 60; }
      const since = new Date(Date.now() - 30 * 864e5);
      const peers = await db.order.findMany({ where: { agentSlug: order.agentSlug, createdAt: { gte: since }, id: { not: order.id } },
        select: { buyerIp: true, deviceId: true, paymentAccountHash: true, customerEmail: true } });
      if (deviceId && peers.some(p => p.deviceId === deviceId && p.customerEmail !== email)) { flags.push("same_device"); score += 30; }
      if (ip && peers.filter(p => p.buyerIp === ip && p.customerEmail !== email).length >= 3) { flags.push("same_ip"); score += 20; }
      if (payHash && peers.some(p => p.paymentAccountHash === payHash && p.customerEmail !== email)) { flags.push("same_payment"); score += 40; }
      if (peers.length >= 20) { flags.push("velocity"); score += 10; }
      for (const f of flags)
        await db.riskEvent.create({ data: { agentId: agent.id, agentSlug: order.agentSlug, orderCode: order.code, type: f, score,
          detail: `IP ${ip || "-"} device ${deviceId || "-"} email ${email}` } }).catch(() => {});
      if (score) await db.agentProfile.update({ where: { id: agent.id }, data: { riskScore: { increment: score } } }).catch(() => {});
    }
  }
  await db.order.update({ where: { id: order.id }, data: { buyerIp: ip || null, deviceId, paymentAccountHash: payHash, riskFlags: flags.join(",") } }).catch(() => {});
  return { flags, score, ip, deviceId };
}
export async function penalizeAgent(agentId: string, action: string, reason: string, operator = "admin") {
  const status = action === "warn" ? "warned" : action === "freeze" ? "frozen" : action === "ban" ? "banned" : "none";
  const agent = await db.agentProfile.update({ where: { id: agentId }, data: { penaltyStatus: status, penaltyNote: reason || null,
    ...(action === "ban" ? { status: "rejected" } : {}) } });
  await db.penaltyLog.create({ data: { agentId, action, reason, operator } });
  await db.notification.create({ data: { agentId, audience: "agent",
    titlePt: `Conta: ${status}`, titleZh: `账号处罚：${status}`, bodyPt: reason, bodyZh: reason } }).catch(() => {});
  return agent;
}
export const agentPenalized = (a: any) => a && ["frozen", "banned"].includes(a.penaltyStatus);

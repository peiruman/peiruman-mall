import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { db, getSettings } from "@/lib/db";

// WhatsApp Business Platform Webhook
// Meta 后台填写：回调网址 https://peiruman.com.br/api/whatsapp/webhook
// 验证口令 = 后台「系统设置-营销与像素-WhatsApp Webhook 验证口令」(whatsappVerifyToken)，
// 或服务器 .env WHATSAPP_VERIFY_TOKEN（二选一，后台优先）。口令自己编一串即可，两边填一致。
// 必须：后台填 WhatsApp App Secret 后 POST 才受理（校验 x-hub-signature-256）；未配置直接 503，
// 避免任何人伪造回调往通知中心灌数据。配置位置：系统设置-营销与像素，或 .env WHATSAPP_APP_SECRET。
// 收到消息/状态后记录到后台通知中心（audience=admin），日志搜 [whatsapp webhook]。

async function cfg() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  return {
    verifyToken: (s.whatsappVerifyToken || process.env.WHATSAPP_VERIFY_TOKEN || "").trim(),
    appSecret: (s.whatsappAppSecret || process.env.WHATSAPP_APP_SECRET || "").trim(),
  };
}

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a), bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// Meta 验证回调：GET ?hub.mode=subscribe&hub.verify_token=xxx&hub.challenge=yyy
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode") || "";
  const token = url.searchParams.get("hub.verify_token") || "";
  const challenge = url.searchParams.get("hub.challenge") || "";
  const { verifyToken } = await cfg();
  if (!verifyToken) {
    console.error("[whatsapp webhook] 验证失败：后台未设置 WhatsApp Webhook 验证口令（系统设置-营销与像素）");
    return new NextResponse("verify token not configured", { status: 403 });
  }
  if (mode === "subscribe" && safeEqual(token, verifyToken)) {
    console.info("[whatsapp webhook] 验证通过 ✓");
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  console.error(`[whatsapp webhook] 验证失败 mode=${mode || "(空)"} 口令一致=${safeEqual(token, verifyToken)}，请核对 Meta 回调页与后台验证口令是否一致`);
  return new NextResponse("verification failed", { status: 403 });
}

function messageText(m: any): string {
  switch (m?.type) {
    case "text": return m.text?.body || "";
    case "button": return m.button?.text || "";
    case "interactive": return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "";
    case "image": case "video": case "document": return m[m.type]?.caption || `[${m.type}]`;
    case "audio": return "[áudio/语音]";
    case "sticker": return "[figurinha/贴纸]";
    case "location": return `[localização/位置 ${m.location?.latitude ?? ""},${m.location?.longitude ?? ""}] ${m.location?.name || ""}`.trim();
    case "reaction": return `[reação/表情 ${m.reaction?.emoji || ""}]`;
    case "contacts": return "[contato/名片]";
    case "order": return `[pedido/目录订单 ${m.order?.product_items?.length || 0} itens]`;
    default: return `[${m?.type || "mensagem"}]`;
  }
}

async function record(type: string, dedupId: string, titleZh: string, titlePt: string, body: string) {
  // Meta 会重试回调：同一消息/状态 id 只记一次
  if (dedupId) {
    const dup = await db.notification.findFirst({
      where: { audience: "admin", type, bodyPt: { contains: dedupId } }, select: { id: true },
    }).catch(() => null);
    if (dup) return false;
  }
  await db.notification.create({
    data: { audience: "admin", type, titleZh, titlePt, bodyZh: body, bodyPt: body },
  }).catch(e => console.error("[whatsapp webhook] 记录失败", e));
  return true;
}

const MAX_MESSAGES_PER_REQUEST = 20; // 单请求消息上限，防伪造/异常大批量灌通知表
const MAX_STATUSES_PER_REQUEST = 100;
export async function POST(req: Request) {
  const raw = await req.text().catch(() => "");
  if (raw.length > 262144) return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  const { appSecret } = await cfg();
  if (!appSecret) {
    console.error("[whatsapp webhook] 拒绝 POST：未配置 WhatsApp App Secret（系统设置-营销与像素或 .env WHATSAPP_APP_SECRET），配置后回调才受理");
    return NextResponse.json({ ok: false, error: "webhook not configured" }, { status: 503 });
  }
  const sig = req.headers.get("x-hub-signature-256") || "";
  const expected = "sha256=" + createHmac("sha256", appSecret).update(raw).digest("hex");
  if (!safeEqual(sig, expected)) {
    console.error("[whatsapp webhook] 签名校验失败，拒绝回调（核对后台 WhatsApp App Secret）");
    return NextResponse.json({ ok: false, error: "bad signature" }, { status: 403 });
  }
  let body: any = {};
  try { body = JSON.parse(raw || "{}"); } catch { /* 非 JSON 也回 200，避免 Meta 反复重试 */ }
  let messages = 0, statuses = 0, seenMessages = 0, seenStatuses = 0;
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      const v = change?.value || {};
      const names = new Map<string, string>(
        (v.contacts || []).map((c: any) => [String(c.wa_id || ""), String(c.profile?.name || "")]));
      for (const m of v.messages || []) {
        if (++seenMessages > MAX_MESSAGES_PER_REQUEST) { console.error(`[whatsapp webhook] 单请求消息超上限 ${MAX_MESSAGES_PER_REQUEST}，其余忽略`); break; }
        const from = String(m.from || "");
        const name = names.get(from) || "";
        const text = messageText(m);
        const when = m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : "";
        const detail = `WhatsApp ${from}${name ? ` (${name})` : ""}：${text} · id=${m.id || ""}${when ? ` · ${when}` : ""}`;
        if (await record("whatsapp_message", String(m.id || ""),
          `💬 WhatsApp 新消息 ${name || from}`, `💬 Nova mensagem WhatsApp ${name || from}`, detail)) messages++;
        console.info(`[whatsapp webhook] 消息 from=${from} type=${m.type} text=${text.slice(0, 80)}`);
      }
      for (const st of v.statuses || []) {
        if (++seenStatuses > MAX_STATUSES_PER_REQUEST) { console.error(`[whatsapp webhook] 单请求状态超上限 ${MAX_STATUSES_PER_REQUEST}，其余忽略`); break; }
        const err = (st.errors || []).map((e: any) => `${e.code || ""} ${e.title || e.message || ""}`.trim()).join("; ");
        const detail = `WhatsApp 状态 ${st.status || ""} → ${st.recipient_id || ""} · id=${st.id || ""}${err ? ` · erro=${err}` : ""}`;
        // 状态会多次推进（sent→delivered→read），按 id+status 去重
        if (await record("whatsapp_status", `${st.id || ""}:${st.status || ""}`,
          `WhatsApp 消息状态：${st.status || ""}`, `Status WhatsApp: ${st.status || ""}`, detail)) statuses++;
        console.info(`[whatsapp webhook] 状态 ${st.status} recipient=${st.recipient_id}${err ? ` erro=${err}` : ""}`);
      }
      if (!v.messages?.length && !v.statuses?.length)
        console.info(`[whatsapp webhook] 其他回调 field=${change?.field || "?"} ${JSON.stringify(v).slice(0, 300)}`);
    }
  }
  return NextResponse.json({ ok: true, messages, statuses });
}

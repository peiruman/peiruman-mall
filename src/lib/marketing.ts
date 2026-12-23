// 营销媒体渠道配置：.env 优先，其次后台 SiteSetting，未配置=演示模式
import { getSettings } from "./db";

export async function channelStatus() {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const has = (env: string, key: string) => !!(process.env[env] || s[key]);
  return [
    { id: "whatsapp", name: "WhatsApp Business API", configured: has("WHATSAPP_ACCESS_TOKEN", "whatsappToken"),
      desc: "客服消息、订单通知、目录分享", apply: "Meta 开发者平台创建应用 → 添加 WhatsApp 产品 → 验证商家号码 → 获取 Phone Number ID 与永久 Token" },
    { id: "instagram", name: "Instagram Graph API", configured: has("INSTAGRAM_BUSINESS_ACCOUNT_ID", "instagramAccountId") && (has("FACEBOOK_PAGE_ACCESS_TOKEN", "facebookPageToken") || !!s.metaSystemUserToken),
      desc: "发布帖子/Reels、商品标签", apply: "Instagram 转商业账号并绑定 Facebook 主页 → Meta 开发者应用申请 instagram_content_publish 权限" },
    { id: "facebook", name: "Facebook Page", configured: has("FACEBOOK_PAGE_ACCESS_TOKEN", "facebookPageToken"),
      desc: "主页发帖、广告投放", apply: "Meta 开发者应用 → pages_manage_posts 权限 → 获取主页长期 Token" },
    { id: "tiktok", name: "TikTok", configured: has("TIKTOK_ACCESS_TOKEN", "tiktokToken"),
      desc: "视频发布、TikTok Shop 同步", apply: "TikTok for Developers 注册应用 → 申请 Content Posting API / Shop API 权限" },
    { id: "google", name: "Google (GA / Ads / Merchant)", configured: has("GOOGLE_ANALYTICS_ID", "googleAnalyticsId"),
      desc: "数据分析、广告转化、购物免费列表", apply: "Google Analytics 建媒体资源；Merchant Center 验证域名并提交 /feed/google.xml；Google Ads 建转化操作" },
  ];
}

// 一键分享链接（带代理归因参数）
export function shareLinks(opts: { siteUrl: string; productSlug?: string; agentSlug?: string; text: string }) {
  const path = opts.productSlug ? `/produto/${opts.productSlug}` : opts.agentSlug ? `/loja/${opts.agentSlug}` : "/";
  const url = `${opts.siteUrl}${path}${opts.agentSlug && opts.productSlug ? `?loja=${opts.agentSlug}` : ""}`;
  const enc = encodeURIComponent;
  const withUtm = (ch: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=${ch}&utm_medium=share`;
  return {
    url,
    whatsapp: `https://wa.me/?text=${enc(opts.text + " " + withUtm("whatsapp"))}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(withUtm("facebook"))}`,
    telegram: `https://t.me/share/url?url=${enc(withUtm("telegram"))}&text=${enc(opts.text)}`,
    // Instagram/TikTok 无网页直发链接：复制文案+下载素材后在 App 发布（素材包）
    instagram: null, tiktok: null,
  };
}

// WhatsApp 订单通知（配置 Token 后真实发送；未配置演示模式只记录）
export async function sendWhatsAppNotification(phone: string, message: string) {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const token = process.env.WHATSAPP_ACCESS_TOKEN || s.whatsappToken;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || s.whatsappPhoneNumberId;
  if (!token || !phoneId) return { demo: true, message: "演示模式：未配置 WhatsApp Business API，通知未真实发送" };
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: phone.replace(/\D/g, ""), type: "text", text: { body: message } }),
  });
  return { demo: false, ok: res.ok, data: await res.json().catch(() => ({})) };
}

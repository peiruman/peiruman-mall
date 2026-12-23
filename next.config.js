/** @type {import('next').NextConfig} */
// 完整 CSP 先以 Report-Only 下发（只报告不拦截）：白名单已含像素(Meta/TikTok/GA/GTM)、
// Mercado Pago Bricks(sdk.mercadopago.com + iframe/3DS)、Shopee 图(susercontent/shopee)、
// WhatsApp(wa.me 跳转)、ViaCEP、二维码(api.qrserver.com)。观察浏览器控制台/报告无误报、
// 且支付/像素实测正常后，再把同一串改到 Content-Security-Policy 强制执行；
// 在此之前保留下方原有强制 CSP（frame-ancestors/base-uri/object-src/form-action）不变。
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://analytics.tiktok.com https://sdk.mercadopago.com https://*.mercadopago.com https://*.mercadopago.com.br",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.susercontent.com https://*.shopee.com.br https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://www.google-analytics.com https://www.googletagmanager.com https://*.mercadopago.com https://api.qrserver.com",
  "font-src 'self' data:",
  "connect-src 'self' https://viacep.com.br https://www.google-analytics.com https://www.googletagmanager.com https://connect.facebook.net https://www.facebook.com https://analytics.tiktok.com https://sdk.mercadopago.com https://api.mercadopago.com https://*.mercadopago.com https://*.mercadopago.com.br",
  "frame-src 'self' https://www.googletagmanager.com https://sdk.mercadopago.com https://*.mercadopago.com https://*.mercadopago.com.br https://www.facebook.com",
  "media-src 'self' blob: https://*.susercontent.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'self' https://*.facebook.com https://*.instagram.com",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self' https://*.mercadopago.com https://*.mercadopago.com.br https://wa.me",
].join("; ");
module.exports = { reactStrictMode: true, compress: true, poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"], minimumCacheTTL: 86400,
    remotePatterns: [{ protocol: "https", hostname: "**.susercontent.com" }, { protocol: "https", hostname: "**.shopee.com.br" }] },
  experimental: { optimizePackageImports: [] },
  // 运行时上传图：public 静态处理对构建后新文件直接 404，必须在文件系统前重写到服务路由
  async redirects() { return [
    // 旧服饰分类链接 301 到新一级分类（服饰鞋帽）
    { source: "/produtos", has: [{ type: "query", key: "categoria", value: "moda-feminina" }],
      destination: "/produtos?categoria=vestuario-calcados", permanent: true },
  ]; },
  async rewrites() { return { beforeFiles: [
    { source: "/uploads/:file", destination: "/api/uploads/:file" },
  ] }; },
  async headers() { return [
    { source: "/_next/static/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    { source: "/images/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    // 商品图公开缓存保留，但 max-age 收紧到一天（换图/下架后最迟一天失效）
    { source: "/uploads/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=86400" }] },
    { source: "/(.*)", headers: [
    { key: "X-Content-Type-Options", value: "nosniff" },
    // 不设 X-Frame-Options SAMEORIGIN：Meta 校验/预览可能在 facebook.com 内嵌打开网站，
    // 防点击劫持改由下方 CSP frame-ancestors 控制（仅本站 + Meta 域名可嵌）
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    // COOP same-origin：隔离跨源弹窗上下文（支付 Bricks 走 iframe，不受影响，兼容风险低）
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Content-Security-Policy", value: "frame-ancestors 'self' https://*.facebook.com https://*.instagram.com; base-uri 'self'; object-src 'none'; form-action 'self'" },
    { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  ] }]; } };

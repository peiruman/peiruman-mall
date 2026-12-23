import { getSettings } from "@/lib/db";
import { cookies } from "next/headers";
// GA4 (G-...) / GTM 容器 (GTM-...) / Google Ads / Meta Pixel / TikTok Pixel 注入
// （.env 或后台设置配置后生效，未配置不注入；GA 字段填 G- 走 gtag.js，填 GTM- 走 gtm.js 容器）
export default async function Pixels() {
  if (cookies().get("pm_cookie_consent")?.value !== "all") return null; // LGPD: 未同意不加载追踪
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  // 兼容只填 ID 或误粘贴整段 Google 代码：从值里提取 G-/GTM- ID
  const googleId = ((process.env.GOOGLE_ANALYTICS_ID || s.googleAnalyticsId || "").match(/\b(GTM-[A-Za-z0-9]+|G-[A-Za-z0-9]+)\b/i)?.[1] || "").toUpperCase();
  const gtm = googleId.startsWith("GTM-") ? googleId : "";
  const ga = googleId.startsWith("G-") ? googleId : "";
  const ads = /^[A-Za-z0-9/-]+$/.test(process.env.GOOGLE_ADS_CONVERSION_ID || s.googleAdsId || "") ? (process.env.GOOGLE_ADS_CONVERSION_ID || s.googleAdsId) : "";
  const meta = /^\d+$/.test(process.env.META_PIXEL_ID || s.metaPixelId || "") ? (process.env.META_PIXEL_ID || s.metaPixelId) : "";
  const tiktok = /^[A-Za-z0-9]+$/.test(process.env.TIKTOK_PIXEL_ID || s.tiktokPixelId || "") ? (process.env.TIKTOK_PIXEL_ID || s.tiktokPixelId) : "";
  return (<>
    {gtm && <>
      <script dangerouslySetInnerHTML={{ __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');` }} />
      <noscript><iframe src={`https://www.googletagmanager.com/ns.html?id=${gtm}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} /></noscript>
    </>}
    {(ga || ads) && <>
      <script async src={`https://www.googletagmanager.com/gtag/js?id=${ga || ads}`} />
      <script dangerouslySetInnerHTML={{ __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${ga ? `gtag('config','${ga}');` : ""}${ads ? `gtag('config','${ads}');` : ""}` }} />
    </>}
    {meta && <script dangerouslySetInnerHTML={{ __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${meta}');fbq('track','PageView');` }} />}
    {tiktok && <script dangerouslySetInnerHTML={{ __html: `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]={};var n=d.createElement("script");n.type="text/javascript";n.async=!0;n.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(n,a)};ttq.load('${tiktok}');ttq.page();}(window,document,'ttq');` }} />}
  </>);
}

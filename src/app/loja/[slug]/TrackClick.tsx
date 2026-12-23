"use client";
import { useEffect } from "react";
// 代理店铺落地点击统计 + 渠道归因保存（下单时带 channel）
export default function TrackClick({ slug }: { slug: string }) {
  useEffect(() => {
    const ch = new URLSearchParams(location.search).get("utm_source") || "direct";
    if (ch !== "direct") localStorage.setItem("pm_channel", ch);
    fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentSlug: slug, channel: ch, path: location.pathname }) }).catch(() => {});
  }, [slug]);
  return null;
}

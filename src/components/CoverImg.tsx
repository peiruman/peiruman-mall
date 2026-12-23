"use client";
import { useEffect, useState } from "react";
// 封面图：加载失败/坏图自动隐藏，露出下层品牌渐变+文案，绝不白片/破图图标
export default function CoverImg({ src, alt = "", className = "", loading = "lazy" }: {
  src?: string | null; alt?: string; className?: string; loading?: "lazy" | "eager";
}) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [src]);
  if (!src || bad) return null;
  return <img src={src} alt={alt} loading={loading} decoding="async" referrerPolicy="no-referrer"
    onError={() => setBad(true)}
    onLoad={e => { if (!e.currentTarget.naturalWidth) setBad(true); }}
    className={className} />;
}

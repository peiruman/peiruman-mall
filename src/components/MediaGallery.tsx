"use client";
import { useEffect, useState } from "react";
// 商品画廊：最多9图轮播 + 视频播放
export default function MediaGallery({ images, videoUrl, alt }: { images: string[]; videoUrl?: string | null; alt: string }) {
  const imgs = (images || []).filter(Boolean).slice(0, 9);
  const [idx, setIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(!!videoUrl);
  const [specImg, setSpecImg] = useState<string | null>(null); // 选中规格（颜色）实物图覆盖主图
  useEffect(() => {
    const h = (e: any) => { setSpecImg(e.detail || null); if (e.detail) setShowVideo(false); };
    window.addEventListener("pm:spec-image", h);
    return () => window.removeEventListener("pm:spec-image", h);
  }, []);
  return (
    <div className="flex flex-col sm:flex-row-reverse gap-3 min-w-0">
      <div className="w-full flex-1 min-w-0 bg-white overflow-hidden aspect-[4/5] max-h-[75dvh] sm:max-h-none relative">
        {showVideo && videoUrl
          ? <video src={videoUrl} controls autoPlay muted loop playsInline poster={imgs[0]} className="w-full h-full object-contain bg-black" />
          : <img width={1200} height={1500} fetchPriority="high" decoding="async" referrerPolicy="no-referrer" src={specImg || imgs[idx] || "/images/placeholder.svg"} alt={alt} className="w-full h-full object-contain" />}
        {videoUrl && !showVideo && (
          <button onClick={() => setShowVideo(true)} aria-label="play"
            className="absolute inset-0 flex items-center justify-center">
            <span className="bg-black/60 text-white text-3xl w-16 h-16 rounded-full flex items-center justify-center">▶</span>
          </button>)}
        {imgs.length > 1 && !showVideo && <>
          <button type="button" aria-label="Foto anterior" className="absolute z-10 left-2 top-1/2 -translate-y-1/2 bg-white/90 shadow rounded-full w-11 h-11 min-w-[44px] min-h-[44px] text-2xl leading-none font-black flex items-center justify-center"
            onClick={() => { setSpecImg(null); setIdx((idx - 1 + imgs.length) % imgs.length); }}>‹</button>
          <button type="button" aria-label="Próxima foto" className="absolute z-10 right-2 top-1/2 -translate-y-1/2 bg-white/90 shadow rounded-full w-11 h-11 min-w-[44px] min-h-[44px] text-2xl leading-none font-black flex items-center justify-center"
            onClick={() => { setSpecImg(null); setIdx((idx + 1) % imgs.length); }}>›</button>
          <span className="absolute bottom-2 right-3 bg-black/55 text-white text-xs rounded-full px-2 py-0.5">{idx + 1}/{imgs.length}</span>
        </>}
      </div>
      {(imgs.length > 1 || videoUrl) && <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto sm:max-h-[640px] pb-1 shrink-0 min-w-0">
        {videoUrl && <button onClick={() => setShowVideo(true)}
          className={`shrink-0 w-14 h-14 sm:w-16 sm:h-16 bg-black text-white flex items-center justify-center border-2 ${showVideo ? "border-black" : "border-transparent"}`}>▶</button>}
        {imgs.map((src, i) => <button key={i} onClick={() => { setIdx(i); setShowVideo(false); setSpecImg(null); }}
          className={`shrink-0 w-14 h-14 sm:w-16 sm:h-16 overflow-hidden border-2 ${!showVideo && idx === i ? "border-black" : "border-transparent"}`}>
          <img width={128} height={128} loading="lazy" decoding="async" referrerPolicy="no-referrer" src={src} alt="" className="w-full h-full object-cover" /></button>)}
      </div>}
    </div>
  );
}

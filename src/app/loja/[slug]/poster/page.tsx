import { notFound } from "next/navigation";
import { db, getSettings } from "@/lib/db";
import { formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { freeShippingLabel, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
export const dynamic = "force-dynamic";
// 代理分享海报页：截图/打印分享，带店铺二维码（归因）
export default async function AgentPoster({ params }: { params: { slug: string } }) {
  const agent = await db.agentProfile.findUnique({ where: { slug: params.slug } });
  if (!agent || agent.status !== "approved") notFound();
  const settings = await getSettings().catch(() => ({} as Record<string, string>));
  const pixDiscountPercent = pixDiscountPercentFromSettings(settings);
  const freeShippingThreshold = freeShippingThresholdFromSettings(settings);
  const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://peiruman.com.br" : "http://localhost:3000");
  const url = `${site}/loja/${agent.slug}`;
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(url)}`;
  return (
    <div className="min-h-screen bg-brand text-white flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full text-center">
        <div className="text-gold font-bold tracking-[0.4em]">PEIRUMAN</div>
        <h1 className="mt-4 text-4xl font-black leading-tight">{agent.storeName}</h1>
        <p className="mt-3 text-white/80">Moda, beleza, casa e tecnologia<br />{pixDiscountPercent > 0 ? `${formatPixDiscountPercent(pixDiscountPercent)}% OFF no Pix · ` : ""}{freeShippingLabel(freeShippingThreshold, false)}</p>
        <div className="mt-8 bg-white rounded-3xl p-6 inline-block">
          <img src={qr} alt="QR Code" className="w-64 h-64" />
        </div>
        <p className="mt-6 font-bold">Aponte a câmera e compre agora 📱</p>
        <p className="mt-1 text-white/60 text-sm break-all">{url}</p>
        <p className="mt-8 text-xs text-white/40">截图保存本页即可分享到 WhatsApp / Instagram / TikTok</p>
      </div>
    </div>
  );
}

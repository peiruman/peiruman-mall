"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
import UploadBtn from "@/components/UploadBtn";
const input = "border rounded-xl px-3 py-2 text-sm w-full";
export default function StudioEditor({ listing, zh }: any) {
  const router = useRouter();
  const p = listing.product;
  const [f, setF] = useState<any>({
    customTitlePt: listing.customTitlePt || "", customTitleZh: listing.customTitleZh || "",
    customDescPt: listing.customDescPt || "", customDescZh: listing.customDescZh || "",
    customCover: listing.customCover || "", customVideoUrl: listing.customVideoUrl || "",
    images: (() => { try { return JSON.parse(listing.customImagesJson || "[]").join("\n"); } catch { return ""; } })(),
  });
  const [msg, setMsg] = useState("");
  const [ai, setAi] = useState({ style: "vendas", scriptPt: "", durationSec: 30 });
  const [job, setJob] = useState<any>(null);
  const uploadVideo = async (file?: File) => {
    if (!file) return;
    if (!/mp4|webm/.test(file.type)) { setMsg(zh ? "只支持 MP4/WebM" : "Apenas MP4/WebM"); return; }
    if (file.size > 30 * 1024 * 1024) { setMsg(zh ? "视频最大 30MB" : "Vídeo máx. 30MB"); return; }
    setMsg(zh ? "视频上传中..." : "Enviando vídeo...");
    const dataUrl = await new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
    const d = await (await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl }) })).json();
    if (d.ok) { set("customVideoUrl", d.url); setMsg(zh ? "视频已上传，点保存绑定到你的专属版" : "Vídeo enviado, salve para aplicar"); }
    else setMsg(d.error || "Erro");
  };
  const genAi = async () => {
    const d = await callApi("/api/agent", { action: "studio.aiVideo", id: listing.id, ...ai,
      scriptPt: ai.scriptPt || `${f.customTitlePt || p.namePt}. ${f.customDescPt || p.descPt || ""}`.slice(0, 300) });
    if (!d.ok && !d.jobId) { setMsg(d.error || "Erro"); return; }
    setJob({ id: d.jobId, status: d.status || "processing", demo: d.demo }); setMsg(d.message || "");
    const timer = setInterval(async () => {
      const s2 = await callApi("/api/agent", { action: "studio.aiVideoStatus", jobId: d.jobId });
      setJob({ id: d.jobId, status: s2.status, demo: s2.demo });
      if (s2.status === "done") { clearInterval(timer); if (s2.videoUrl) set("customVideoUrl", s2.videoUrl);
        setMsg(s2.message || (zh ? "AI 视频已生成并绑定专属版" : "Vídeo IA pronto")); router.refresh(); }
      if (s2.status === "failed") { clearInterval(timer); setMsg(s2.error || "Falhou"); }
    }, 2000);
  };
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const pack = () => { // 素材包下载：标题/卖点/图片/视频链接清单
    const text = [`PEIRUMAN 素材包 / Pacote de materiais`, `商品: ${p.namePt} / ${p.nameZh}`,
      `我的标题: ${f.customTitlePt || p.namePt}`, `卖点: ${f.customDescPt || p.descPt}`,
      `封面: ${f.customCover || p.imageUrl}`, `图集:\n${f.images || p.imageUrl}`,
      `视频: ${f.customVideoUrl || p.videoUrl || "(待生成/上传)"}`,
      `店铺链接带 ?loja= 分享，文案发布前已过违规词检测。`].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `peiruman-material-${p.slug}.txt`; a.click();
  };
  return (
    <details className="border rounded-2xl bg-white text-sm">
      <summary className="p-4 cursor-pointer flex gap-3 items-center">
        <img src={f.customCover || p.imageUrl} alt="" className="w-12 h-14 object-cover rounded-xl bg-cream" />
        <span className="flex-1"><b>{f.customTitleZh || p.nameZh}</b><br />
          <span className="text-gray-400">{f.customTitlePt || p.namePt}</span></span>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${listing.materialStatus === "approved" ? "bg-green-100 text-green-800" : listing.materialStatus === "pending" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>
          {listing.materialStatus === "approved" ? (zh ? "专属素材已生效" : "Ativo") : listing.materialStatus === "pending" ? (zh ? "待商家审核" : "Em análise") : (zh ? "已驳回" : "Recusado")}</span>
      </summary>
      <div className="border-t p-4 space-y-3">
        {listing.materialRejectReason && <p className="text-red-600 text-xs">{listing.materialRejectReason}</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          <input className={input} placeholder={zh ? "我的标题（葡语，留空用官网）" : "Meu título (PT)"} value={f.customTitlePt} onChange={e => set("customTitlePt", e.target.value)} />
          <input className={input} placeholder={zh ? "我的标题（中文）" : "Meu título (ZH)"} value={f.customTitleZh} onChange={e => set("customTitleZh", e.target.value)} />
          <textarea className={input} rows={2} placeholder={zh ? "我的卖点文案（葡语）" : "Minha descrição (PT)"} value={f.customDescPt} onChange={e => set("customDescPt", e.target.value)} />
          <textarea className={input} rows={2} placeholder={zh ? "我的卖点文案（中文）" : "Minha descrição (ZH)"} value={f.customDescZh} onChange={e => set("customDescZh", e.target.value)} />
          <div className="flex gap-2 items-center"><input className={input} placeholder={zh ? "专属封面图 URL" : "Capa exclusiva URL"} value={f.customCover} onChange={e => set("customCover", e.target.value)} />
            <UploadBtn accept="image/*" label={zh ? "上传封面" : "Enviar capa"} onUrl={u => set("customCover", u)} /></div>
          <div className="flex gap-2 items-center"><input className={input} placeholder={zh ? "专属视频 URL MP4/WebM" : "Vídeo exclusivo URL"} value={f.customVideoUrl} onChange={e => set("customVideoUrl", e.target.value)} />
            <label className="border rounded-full px-3 py-1.5 text-sm bg-white cursor-pointer whitespace-nowrap">{zh ? "上传视频≤30MB" : "Enviar vídeo≤30MB"}
              <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={e => uploadVideo(e.target.files?.[0])} /></label></div>
        </div>
        <textarea className={input} rows={3} placeholder={zh ? "专属图集：每行一个图片 URL，最多9图" : "Galeria: 1 URL por linha, máx. 9"} value={f.images} onChange={e => set("images", e.target.value)} />
        <div className="flex gap-2 flex-wrap items-center">
          <UploadBtn accept="image/*" label={zh ? "上传图集图片" : "Enviar foto"} onUrl={u => set("images", [f.images, u].filter(Boolean).join("\n"))} />
          <button className="border rounded-full px-4 py-2 font-bold" onClick={pack}>⬇️ {zh ? "下载素材包" : "Baixar materiais"}</button>
          <button className="ml-auto bg-brand text-white font-bold px-5 py-2 rounded-full" onClick={async () => {
            const d = await callApi("/api/agent", { action: "studio.save", id: listing.id, ...f,
              customImages: f.images.split("\n").map((x: string) => x.trim()).filter(Boolean).slice(0, 9) });
            if (d.ok) { setMsg(d.pendingReview ? (zh ? "已提交，待商家审核后在店铺生效" : "Enviado para análise") : (zh ? "已保存，你的店铺已更新（官网不变）✓" : "Salvo na sua loja ✓")); router.refresh(); }
          }}>{zh ? "保存到我的店铺" : "Salvar na minha loja"}</button>
        </div>
        <div className="border border-dashed border-emerald-300 bg-emerald-50/50 rounded-2xl p-3 space-y-2">
          <b>{zh ? "AI 在线生成专属视频" : "Gerar vídeo exclusivo com IA"}</b>
          <div className="grid sm:grid-cols-3 gap-2">
            <select className={input} value={ai.style} onChange={e => setAi({ ...ai, style: e.target.value })}>
              <option value="vendas">{zh ? "口播带货" : "Vendas com narração"}</option>
              <option value="cena">{zh ? "场景展示" : "Cena de uso"}</option>
              <option value="unboxing">{zh ? "开箱测评" : "Unboxing"}</option>
              <option value="festival">{zh ? "节日促销" : "Promoção / festival"}</option>
            </select>
            <select className={input} value={ai.durationSec} onChange={e => setAi({ ...ai, durationSec: parseInt(e.target.value) })}>
              <option value={15}>15s</option><option value={30}>30s</option><option value={60}>60s</option>
            </select>
            <button className="bg-emerald-700 text-white rounded-xl font-bold px-4 py-2" onClick={genAi}>
              {job?.status === "processing" ? (zh ? "生成中..." : "Gerando...") : (zh ? "生成视频" : "Gerar vídeo")}</button>
          </div>
          <textarea className={input} rows={2} value={ai.scriptPt} onChange={e => setAi({ ...ai, scriptPt: e.target.value })}
            placeholder={zh ? "葡语口播文案（留空自动用标题+卖点）" : "Roteiro em português (vazio = título + descrição)"} />
          {job && <p className="text-xs">{zh ? "任务状态" : "Status"}: <b>{job.status}</b>{job.demo ? (zh ? "（演示生成：AI 服务未配置）" : " (demonstração)") : ""}</p>}
        </div>
        {f.customVideoUrl && <video src={f.customVideoUrl} controls playsInline className="w-full max-w-sm rounded-2xl bg-black aspect-[9/16] max-h-96 object-cover" />}
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <p className="text-xs text-gray-400">{zh ? "标题/卖点发布前自动违规词检测；专属版本只在你的店铺展示，与官网和其他代理不同。" : "Título e descrição passam por verificação de conformidade."}</p>
      </div>
    </details>
  );
}

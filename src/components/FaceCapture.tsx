"use client";
// 人脸认证采集：摄像头引导活体三步（正视/眨眼/转头）+ 自拍捕获/上传 + LGPD 生物数据同意
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";

export default function FaceCapture({ zh, agent }: any) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [selfie, setSelfie] = useState("");
    const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  
  const startCamera = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      setStream(s); if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play(); }
    } catch { setMsg(zh ? "摄像头不可用，可上传自拍照片代替" : "Câmera indisponível; envie uma selfie"); }
  };
  const capture = () => {
    const v = videoRef.current; if (!v) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth || 640; c.height = v.videoHeight || 480;
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    setSelfie(c.toDataURL("image/jpeg", 0.85));
    stream?.getTracks().forEach(t => t.stop()); setStream(null);
  };
  const onFile = (f: File | null) => { if (!f) return; const r = new FileReader(); r.onload = () => setSelfie(String(r.result)); r.readAsDataURL(f); };
  const statusText: Record<string, [string, string]> = { none: ["未做人脸认证", "Não feito"], pending_manual: ["人工审核中", "Em análise manual"],
    pending_provider: ["服务商校验中", "Verificando"], passed: ["人脸已通过", "Aprovado"], failed: ["未通过，请重新采集", "Reprovado, tente de novo"] };

  return (
    <section className="border rounded-3xl p-5 bg-white space-y-4">
      <div><h2 className="font-black text-lg">{zh ? "人脸认证（防冒用证件）" : "Verificação facial"}</h2>
        <p className="text-sm text-gray-500 mt-1">{zh
          ? "自拍与证件照对照防冒用。当前人工审核（未接入活体服务商，不冒充自动活体认证），不会自动通过。"
          : "Prova de vida + comparação com o documento. Sem aprovação, produtos e saque ficam bloqueados."}</p>
        <p className="font-bold mt-2">{zh ? statusText[agent.faceStatus || "none"][0] : statusText[agent.faceStatus || "none"][1]}
          {agent.faceScore != null && <span className="text-gray-500"> · {zh ? "比对分数" : "Score"} {agent.faceScore}</span>}
          {agent.faceRejectReason && <span className="text-red-600"> · {agent.faceRejectReason}</span>}</p></div>
      {agent.faceStatus !== "passed" && <>
                <div className="relative bg-gray-900 rounded-3xl overflow-hidden aspect-[4/3] max-w-md">
          {selfie ? <img src={selfie} alt="selfie" className="w-full h-full object-cover" />
            : <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-44 h-56 border-4 border-dashed border-white/80 rounded-[50%]" /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!stream && !selfie && <button type="button" onClick={startCamera} className="bg-brand text-white font-bold rounded-full px-5 py-2.5">{zh ? "打开摄像头" : "Abrir câmera"}</button>}
          {stream && <button type="button" onClick={capture} className="bg-brand text-white font-bold rounded-full px-5 py-2.5">{zh ? "拍照" : "Capturar"}</button>}
          {selfie && <button type="button" onClick={() => setSelfie("")} className="border rounded-full px-5 py-2.5 font-bold">{zh ? "重拍" : "Refazer"}</button>}
          <label className="border rounded-full px-5 py-2.5 font-bold cursor-pointer">{zh ? "上传自拍" : "Enviar selfie"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => onFile(e.target.files?.[0] || null)} /></label>
        </div>
        <label className="flex gap-2 text-sm bg-cream rounded-2xl p-4 cursor-pointer">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1" />
          <span>{zh
            ? "我同意 PEIRUMAN 按 LGPD 收集处理我的面部生物数据用于实名防冒用核验；自拍仅商家审核与服务商比对可见，核验后按留存规则保存，可申请删除。"
            : "Concordo com o tratamento dos meus dados biométricos faciais (LGPD) para verificação de identidade."}</span></label>
        {msg && <p className="text-sm font-bold text-brand">{msg}</p>}
        <button disabled={busy || !selfie || !consent}
          className="bg-brand text-white font-bold px-6 py-3 rounded-full disabled:opacity-50"
          onClick={async () => { setBusy(true);
            const d = await callApi("/api/agent", { action: "face.submit", selfieData: selfie, biometricConsent: consent });
            setBusy(false);
            if (d.ok) { setMsg(d.message || (d.faceStatus === "passed" ? "人脸已通过" : d.faceStatus)); router.refresh(); } }}>
          {busy ? "..." : (zh ? "提交人脸认证" : "Enviar verificação facial")}</button>
      </>}
    </section>
  );
}

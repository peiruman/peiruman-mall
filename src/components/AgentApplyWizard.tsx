"use client";
// 代理申请五步向导：了解合作 → 选 CPF/CNPJ → 填资料传证件 → 身份核验(人工/服务商) → 签协议提交
// 草稿：localStorage + 服务端 application.draft 双存，中途退出下次续填。上传：拍照/相册/预览/重传/进度/失败重试。
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./AccountUI";
import { APPLICATION_STATES, STAGED_PERMISSIONS, applicationState, applicationReason, maskDocument } from "@/lib/agentApplication";

const GOLD = "#a8843c";
const input = "w-full border border-neutral-300 rounded-xl px-4 min-h-[48px] text-base bg-white text-black placeholder:text-neutral-400";
const primary = "min-h-[48px] px-6 rounded-xl bg-black text-white font-black text-sm disabled:opacity-40 inline-flex items-center justify-center gap-2";
const ghost = "min-h-[48px] px-5 rounded-xl border border-neutral-300 bg-white text-black font-bold text-sm inline-flex items-center justify-center gap-2";

function postWithProgress(body: any, onProgress: (pct: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/agent");
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    xhr.onload = () => { try { resolve({ status: xhr.status, ...JSON.parse(xhr.responseText || "{}") }); } catch { reject(new Error("parse")); } };
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(JSON.stringify(body));
  });
}
async function readFile(file: File, allowPdf = false): Promise<string> {
  const types = allowPdf ? ["image/jpeg", "image/png", "image/webp", "application/pdf"] : ["image/jpeg", "image/png", "image/webp"];
  if (!types.includes(file.type)) throw new Error("format");
  if (file.size > 5 * 1024 * 1024) throw new Error("5MB");
  return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
}
// 客户端校验位预检（仅查格式/校验位，不代表证件真实性，真实性由人工/服务商核验）
function docChecksum(type: string, v: string): boolean {
  const d = v.replace(/\D/g, "");
  if (type === "cpf") {
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const dig = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = s * 10 % 11; return r === 10 ? 0 : r; };
    return dig(9) === +d[9] && dig(10) === +d[10];
  }
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dig = (n: number) => { let s = 0, w = n - 7; for (let i = 0; i < n; i++) { s += +d[i] * w--; if (w < 2) w = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dig(12) === +d[12] && dig(13) === +d[13];
}

function UploadSlot({ zh, label, pdf, value, onChange }: any) {
  const camRef = useRef<HTMLInputElement>(null); const galRef = useRef<HTMLInputElement>(null);
  const pick = async (f: File | null) => { if (!f) return; try { onChange({ name: f.name, data: await readFile(f, pdf), pdf: f.type === "application/pdf" }); } catch { onChange({ error: true }); } };
  return (
    <div className="border border-dashed border-neutral-300 rounded-2xl p-4 bg-white">
      <p className="text-sm font-bold text-black flex items-center gap-2"><Icon name="image" size={18} />{label}<span className="text-red-600">*</span></p>
      {value?.data && !value.pdf && <img src={value.data} alt={label} className="mt-3 w-full max-h-52 object-contain rounded-xl border border-neutral-200 bg-neutral-50" />}
      {value?.data && value.pdf && <p className="mt-3 text-sm font-bold text-neutral-700 flex items-center gap-2"><Icon name="invoice" size={18} />{value.name}</p>}
      {value?.error && <p className="mt-2 text-sm font-bold text-red-600">{zh ? "文件需 JPG/PNG/WebP（公司文件可 PDF）且 ≤5MB，请重试" : "JPG/PNG/WebP (PDF p/ empresa) até 5MB, tente de novo"}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={ghost} onClick={() => camRef.current?.click()}>{zh ? "拍照" : "Tirar foto"}</button>
        <button type="button" className={ghost} onClick={() => galRef.current?.click()}>{value?.data ? (zh ? "重新上传" : "Enviar de novo") : (zh ? "从相册选择" : "Da galeria")}</button>
        {value?.data && <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-700"><Icon name="check" size={16} />{zh ? "已选择" : "Selecionado"}</span>}
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0] || null)} />
      <input ref={galRef} type="file" accept={pdf ? "image/jpeg,image/png,image/webp,application/pdf" : "image/jpeg,image/png,image/webp"} className="hidden" onChange={(e) => pick(e.target.files?.[0] || null)} />
    </div>
  );
}

export default function AgentApplyWizard({ zh, agent, agreementVersion }: any) {
  const router = useRouter();
  const state = applicationState(agent);
  const reason = applicationReason(agent);
  const serverDraft = (() => { try { return JSON.parse(agent.applicationDraftJson || "{}"); } catch { return {}; } })();
  const [step, setStep] = useState<number>(Math.min(5, Math.max(1, agent.applicationStep || 1)));
  const [documentType, setDocumentType] = useState(serverDraft.documentType || agent.documentType || "cpf");
  const [document, setDocument] = useState(serverDraft.document || "");
  const [files, setFiles] = useState<Record<string, any>>({});
  const [selfie, setSelfie] = useState<any>(null);
  const [consent, setConsent] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [failed, setFailed] = useState<null | (() => Promise<void>)>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const isCompany = documentType === "cnpj";
  const slots = isCompany ? [
    { key: "cartao", pdf: true, zh: "Cartão CNPJ（公司注册卡）", pt: "Cartão CNPJ" },
    { key: "contrato", pdf: true, zh: "Contrato Social（公司章程）", pt: "Contrato Social" },
    { key: "front", pdf: false, zh: "法人证件正面（RG/CNH/RNE/CRNM）", pt: "Documento do representante — frente" },
    { key: "back", pdf: false, zh: "法人证件反面", pt: "Documento do representante — verso" },
  ] : [
    { key: "front", pdf: false, zh: "个人证件正面（RG/CNH/RNE/CRNM）", pt: "Documento pessoal — frente" },
    { key: "back", pdf: false, zh: "个人证件反面", pt: "Documento pessoal — verso" },
  ];
  const steps = zh ? ["了解合作", "选择身份", "资料与证件", "身份核验", "协议与提交"]
    : ["Parceria", "Identidade", "Dados e documentos", "Verificação", "Acordo e envio"];

  // 草稿续填：本地优先合并（证件图片不进草稿，隐私与体积）
  useEffect(() => {
    try {
      const local = JSON.parse(localStorage.getItem("pm_agent_apply_draft") || "{}");
      if (local.documentType) setDocumentType(local.documentType);
      if (local.document) setDocument(local.document);
      if (local.step) setStep(Math.min(5, Math.max(1, local.step)));
    } catch {}
  }, []);
  const saveDraft = async (nextStep: number) => {
    const draft = { documentType, document: document.replace(/\D/g, ""), step: nextStep };
    try { localStorage.setItem("pm_agent_apply_draft", JSON.stringify(draft)); } catch {}
    fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "application.draft", step: nextStep, draft }) }).catch(() => {});
  };
  const go = (n: number) => { setStep(n); setMsg(""); saveDraft(n); window.scrollTo({ top: 0 }); };

  const submitAll = async () => {
    setBusy(true); setMsg(""); setFailed(null); setProgress(0);
    try {
      const body: any = { action: "identity.submit", documentType, document,
        identityImageData: files.front.data, identityImageName: files.front.name, identityBackData: files.back.data };
      if (isCompany) { body.cartaoCnpjData = files.cartao.data; body.contratoSocialData = files.contrato.data; }
      const d = await postWithProgress(body, setProgress);
      if (!d.ok) throw new Error(d.error || "erro");
      if (selfie?.data) {
        setProgress(0);
        const f = await postWithProgress({ action: "face.submit", selfieData: selfie.data, biometricConsent: consent }, setProgress);
        if (!f.ok) throw new Error(f.error || "erro");
      }
      const a = await postWithProgress({ action: "agreement.accept" }, () => {});
      if (!a.ok) throw new Error(a.error || "erro");
      try { localStorage.removeItem("pm_agent_apply_draft"); } catch {}
      setMsg(zh ? "已提交，正在审核。结果会通过站内通知告诉你。" : "Enviado! Avisaremos pelo centro de notificações.");
      router.refresh();
    } catch (e: any) {
      setMsg((zh ? "提交失败：" : "Falha no envio: ") + (e.message || "") + (zh ? "。资料还在本页，点重试即可。" : ". Toque em tentar de novo."));
      setFailed(() => submitAll);
    }
    setBusy(false); setProgress(null);
  };

  const startCamera = async () => {
    try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      setStream(s); if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play(); } }
    catch { setMsg(zh ? "摄像头不可用，请用下方上传自拍" : "Câmera indisponível; envie uma selfie abaixo"); }
  };
  const capture = () => { const v = videoRef.current; if (!v) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth || 640; c.height = v.videoHeight || 480;
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    setSelfie({ name: "selfie.jpg", data: c.toDataURL("image/jpeg", 0.85) });
    stream?.getTracks().forEach((t) => t.stop()); setStream(null); };

  const stateMeta = APPLICATION_STATES[state];
  return (
    <div className="max-w-3xl mx-auto w-full min-w-0">
      <div className="rounded-3xl bg-black text-white p-5 sm:p-7">
        <p className="text-[12px] font-black tracking-[0.2em]" style={{ color: "#c9a86a" }}>PEIRUMAN PARTNER</p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-black leading-tight">{zh ? "申请成为代理" : "Seja um revendedor"}</h1>
        <p className="mt-1.5 text-sm text-white/70">{zh ? "你来销售，我们负责仓储与发货。无需囤货。" : "Você vende, a gente cuida do estoque e do envio. Sem estoque próprio."}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className={`inline-flex items-center gap-1.5 border rounded-full px-3 py-1 font-black ${stateMeta.tone}`}>
            <Icon name={state === "approved" ? "check" : state === "rejected" || state === "suspended" ? "alert" : "clock"} size={15} />
            {zh ? stateMeta.zh : stateMeta.pt}</span>
          {agent.document && <span className="text-white/70">{(agent.documentType || "").toUpperCase()} {maskDocument(agent.documentType, agent.document)}</span>}
        </div>
        {(state === "rejected" || state === "needs_supplement" || state === "suspended") && reason &&
          <p className="mt-3 text-sm font-bold text-red-300">{zh ? "原因：" : "Motivo: "}{reason}</p>}
        {state === "approved" && <a href="/agent/produtos" className="mt-4 inline-flex min-h-[48px] items-center rounded-xl bg-white text-black font-black px-6 text-sm">{zh ? "已开通，去选品铺货" : "Liberado! Escolher produtos"}</a>}
      </div>

      {state !== "approved" && state !== "suspended" && <>
        <div className="mt-5" aria-label={zh ? "申请进度" : "Progresso"}>
          <div className="flex items-center justify-between text-sm font-bold text-neutral-600">
            <span>{zh ? "申请进度" : "Progresso"}</span><span>{zh ? `第 ${step} 步 / 共 5 步` : `Etapa ${step} de 5`}</span>
          </div>
          <div className="mt-2 flex gap-1.5">{steps.map((s, i) => (
            <button key={s} type="button" aria-label={s} onClick={() => i + 1 < step && go(i + 1)}
              className={`h-1.5 flex-1 rounded-full ${i + 1 <= step ? "bg-black" : "bg-neutral-200"}`} />))}</div>
          <p className="mt-2 text-sm font-black text-black">{steps[step - 1]}</p>
        </div>

        {msg && <div className="mt-4 rounded-2xl border border-neutral-300 bg-white p-4 text-sm font-bold text-black flex flex-wrap items-center gap-3">
          <span className="flex-1 min-w-0">{msg}</span>
          {failed && <button type="button" className={primary} disabled={busy} onClick={() => failed()}>{zh ? "重试提交" : "Tentar de novo"}</button>}
        </div>}
        {progress !== null && <div className="mt-4"><div className="h-2 rounded-full bg-neutral-200 overflow-hidden">
          <div className="h-full bg-black transition-all" style={{ width: `${progress}%` }} /></div>
          <p className="mt-1 text-xs font-bold text-neutral-500">{zh ? "上传中" : "Enviando"} {progress}%</p></div>}

        {step === 1 && <section className="mt-4 space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[[zh ? "无需囤货" : "Sem estoque", "box"], [zh ? "总部发货" : "Envio central", "truck"], [zh ? "佣金 Pix 提现" : "Comissão via Pix", "wallet"]].map(([t, ic]) => (
              <div key={t} className="rounded-2xl border border-neutral-200 bg-white p-3">
                <span className="flex justify-center" style={{ color: GOLD }}><Icon name={ic} size={24} /></span>
                <p className="mt-1.5 text-[13px] font-black text-black leading-snug">{t}</p></div>))}
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <h2 className="font-black text-black">{zh ? "分阶段开放权限" : "Acesso em etapas"}</h2>
            <p className="text-sm text-neutral-500 mt-1">{zh ? "先看懂价值，再完成认证，最后开通经营。未实名也能先准备。" : "Conheça, verifique e só então opere. Você já pode se preparar."}</p>
            <ul className="mt-3 divide-y divide-neutral-100">
              {STAGED_PERMISSIONS.map((p) => (
                <li key={p.key} className="py-2.5 flex items-center gap-2.5 text-sm">
                  <span className={p.open ? "text-emerald-700" : "text-neutral-400"}><Icon name={p.open ? "check" : "lock"} size={17} /></span>
                  <span className="flex-1 min-w-0 font-bold text-black">{zh ? p.zh : p.pt}</span>
                  <span className="text-xs font-bold text-neutral-400">{p.open ? (zh ? "现在可用" : "Disponível") : (zh ? "认证后开通" : "Após verificação")}</span>
                </li>))}
            </ul>
          </div>
          <button type="button" className={`${primary} w-full`} onClick={() => go(2)}>{zh ? "开始申请" : "Começar"} →</button>
        </section>}

        {step === 2 && <section className="mt-4 space-y-3">
          <h2 className="text-xl font-black text-black">{zh ? "请选择你的代理身份" : "Escolha seu tipo de cadastro"}</h2>
          <p className="text-sm text-neutral-500">{zh ? "个人和企业均可申请，选择适合你的合作方式。只收集必要资料。" : "Pessoa física ou empresa. Coletamos só o necessário."}</p>
          {([["cpf", zh ? "个人代理 CPF" : "Pessoa física · CPF", zh ? "适合个人创业及自由职业者" : "Para autônomos e criadores", "user"],
             ["cnpj", zh ? "企业代理 CNPJ" : "Empresa · CNPJ", zh ? "适合已注册的企业及商家" : "Para empresas registradas", "store"]] as const).map(([type, title, desc, ic]) => {
            const selected = documentType === type;
            return <button key={type} type="button" role="radio" aria-checked={selected}
              onClick={() => { setDocumentType(type); setFiles({}); }}
              className={`w-full text-left rounded-2xl border-2 p-4 flex items-center gap-3 min-h-[72px] ${selected ? "border-black bg-neutral-50" : "border-neutral-200 bg-white"}`}>
              <span className="text-black"><Icon name={ic} size={26} /></span>
              <span className="flex-1 min-w-0"><span className="block font-black text-black text-base">{title}</span>
                <span className="block text-sm text-neutral-500 mt-0.5">{desc}</span></span>
              <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${selected ? "border-black bg-black text-white" : "border-neutral-300 text-transparent"}`}>
                <Icon name="check" size={14} /></span>
            </button>; })}
          <div className="rounded-2xl bg-neutral-100 p-4 text-sm flex gap-2.5">
            <span style={{ color: GOLD }}><Icon name="shield" size={20} /></span>
            <p className="text-neutral-700"><b className="text-black">{zh ? "你的资料受到保护" : "Seus dados estão protegidos"}</b><br />
              {zh ? "身份资料仅用于必要的身份核验及合规管理，不会公开展示在代理店铺。" : "Usados só para verificação e conformidade, nunca exibidos na loja."}{" "}
              <a href="/politicas/privacidade" className="underline font-bold text-black">{zh ? "查看隐私政策" : "Política de privacidade"}</a></p>
          </div>
          <div className="flex gap-2"><button type="button" className={ghost} onClick={() => go(1)}>{zh ? "上一步" : "Voltar"}</button>
            <button type="button" className={`${primary} flex-1`} onClick={() => go(3)}>{zh ? "下一步" : "Continuar"} →</button></div>
        </section>}

        {step === 3 && <section className="mt-4 space-y-3">
          <h2 className="text-xl font-black text-black">{zh ? "填写资料与上传证件" : "Dados e documentos"}</h2>
          <label className="block text-sm font-bold text-black">{isCompany ? "CNPJ" : "CPF"}
            <input required inputMode="numeric" autoComplete="off" className={`${input} mt-1.5`} value={document}
              onChange={(e) => setDocument(e.target.value)}
              placeholder={isCompany ? "00.000.000/0001-00" : "000.000.000-00"} /></label>
          {document.replace(/\D/g, "").length >= (isCompany ? 14 : 11) && (
            docChecksum(documentType, document)
              ? <p className="text-sm font-bold text-emerald-700 flex items-center gap-1.5"><Icon name="check" size={16} />{zh ? "号码校验位正确（真实性仍需证件核验）" : "Dígitos verificadores OK (autenticidade é conferida no documento)"}</p>
              : <p className="text-sm font-bold text-red-600">{zh ? "号码校验位不正确，请核对" : "Dígitos verificadores inválidos, confira"}</p>)}
          {slots.map((slot) => <UploadSlot key={slot.key} zh={zh} label={zh ? slot.zh : slot.pt} pdf={slot.pdf}
            value={files[slot.key]} onChange={(v: any) => setFiles({ ...files, [slot.key]: v })} />)}
          <p className="text-xs text-neutral-500">{zh ? "证件照片存放在受保护的后台，不使用公开链接；只有有权限的审核人员可查看，查看有日志。" : "Documentos ficam em área protegida, sem link público; acesso restrito e registrado."}</p>
          <div className="flex gap-2"><button type="button" className={ghost} onClick={() => go(2)}>{zh ? "上一步" : "Voltar"}</button>
            <button type="button" className={`${primary} flex-1`} onClick={() => {
              if (!docChecksum(documentType, document)) { setMsg(zh ? "请先填写正确的 CPF/CNPJ（校验位）" : "Informe um CPF/CNPJ válido"); return; }
              const miss = slots.find((s) => !files[s.key]?.data);
              if (miss) { setMsg((zh ? "请上传：" : "Envie: ") + (zh ? miss.zh : miss.pt)); return; }
              go(4); }}>{zh ? "下一步" : "Continuar"} →</button></div>
        </section>}

        {step === 4 && <section className="mt-4 space-y-3">
          <h2 className="text-xl font-black text-black">{zh ? "身份安全核验" : "Verificação de identidade"}</h2>
          <p className="text-sm text-neutral-600">{zh
            ? "请拍一张本人自拍，与证件照对照，防止冒用他人证件。当前由商家人工审核（尚未接入活体检测服务商，不冒充自动活体认证）；接入 Unico/idwall 等服务商后将改为系统自动核验。"
            : "Tire uma selfie para comparar com o documento. Hoje a análise é manual pela central (ainda sem provedor de prova de vida); com Unico/idwall será automática."}</p>
          <div className="relative bg-neutral-900 rounded-3xl overflow-hidden aspect-[4/3] max-w-md mx-auto w-full">
            {selfie?.data ? <img src={selfie.data} alt="selfie" className="w-full h-full object-cover" />
              : <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-40 h-52 border-2 border-dashed rounded-[50%]" style={{ borderColor: "#c9a86a" }} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!stream && !selfie?.data && <button type="button" className={primary} onClick={startCamera}>{zh ? "打开摄像头拍照" : "Abrir câmera"}</button>}
            {stream && <button type="button" className={primary} onClick={capture}>{zh ? "拍照" : "Capturar"}</button>}
            {selfie?.data && <button type="button" className={ghost} onClick={() => setSelfie(null)}>{zh ? "重拍" : "Refazer"}</button>}
          </div>
          <UploadSlot zh={zh} label={zh ? "或上传自拍照片" : "Ou envie uma selfie"} pdf={false} value={selfie} onChange={setSelfie} />
          <label className="flex gap-2.5 text-sm bg-neutral-100 rounded-2xl p-4 cursor-pointer text-neutral-700">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0" />
            <span>{zh
              ? "我同意 PEIRUMAN 按 LGPD 处理我的面部照片，仅用于实名防冒用核验；自拍仅审核人员与（接入后）认证服务商可见，不公开展示，可申请删除。"
              : "Concordo com o tratamento da minha foto facial (LGPD) só para verificação de identidade, sem exibição pública, com direito de exclusão."}{" "}
              <a href="/politicas/privacidade" className="underline font-bold text-black">{zh ? "隐私政策" : "Privacidade"}</a></span></label>
          <div className="flex gap-2"><button type="button" className={ghost} onClick={() => go(3)}>{zh ? "上一步" : "Voltar"}</button>
            <button type="button" className={`${primary} flex-1`} onClick={() => {
              if (!selfie?.data) { setMsg(zh ? "请先拍照或上传自拍" : "Tire ou envie uma selfie"); return; }
              if (!consent) { setMsg(zh ? "请勾选 LGPD 同意" : "Aceite o consentimento LGPD"); return; }
              go(5); }}>{zh ? "下一步" : "Continuar"} →</button></div>
        </section>}

        {step === 5 && <section className="mt-4 space-y-3">
          <h2 className="text-xl font-black text-black">{zh ? "确认协议并提交审核" : "Acordo e envio"}</h2>
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 text-sm space-y-2 text-neutral-700">
            <p><b className="text-black">{zh ? "身份" : "Cadastro"}：</b>{isCompany ? (zh ? "企业代理 CNPJ" : "Empresa · CNPJ") : (zh ? "个人代理 CPF" : "Pessoa física · CPF")} {maskDocument(documentType, document)}</p>
            <p><b className="text-black">{zh ? "证件" : "Documentos"}：</b>{slots.filter((s) => files[s.key]?.data).length}/{slots.length} {zh ? "已选择" : "selecionados"} · {zh ? "自拍" : "Selfie"} {selfie?.data ? "✓" : "-"}</p>
            <p>{zh ? "提交后进入人工审核；通过后自动开通代理权限并站内通知你。未通过会说明原因，可补充资料重新申请。"
              : "Após o envio, análise manual; aprovado, o acesso é liberado e você é avisado. Se não aprovar, mostramos o motivo para reenviar."}</p>
          </div>
          <label className="flex gap-2.5 text-sm bg-neutral-100 rounded-2xl p-4 cursor-pointer text-neutral-700">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0" />
            <span>{zh ? `我已阅读并同意代理合作协议（版本 ${agreementVersion}）与` : `Li e aceito o acordo de revendedor (versão ${agreementVersion}) e a`}{" "}
              <a href="/politicas/privacidade" className="underline font-bold text-black">{zh ? "隐私政策" : "política de privacidade"}</a></span></label>
          <div className="flex gap-2"><button type="button" className={ghost} onClick={() => go(4)}>{zh ? "上一步" : "Voltar"}</button>
            <button type="button" className={`${primary} flex-1`} disabled={busy || !agree} onClick={submitAll}>
              {busy ? (zh ? "提交中..." : "Enviando...") : (zh ? "提交审核" : "Enviar para análise")}</button></div>
          <p className="text-xs text-neutral-500 text-center">{zh ? "草稿已自动保存，中途退出下次登录继续填写。" : "Rascunho salvo automaticamente; continue depois."}</p>
        </section>}
      </>}
      {state === "suspended" && <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
        {zh ? "你的代理权限已被暂停，正式铺货/销售/提现锁定。如有疑问请联系客服。" : "Seu acesso de revendedor está suspenso. Fale com o suporte."}</p>}
    </div>
  );
}

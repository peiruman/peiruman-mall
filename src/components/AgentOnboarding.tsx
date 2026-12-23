"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";

const input = "w-full border rounded-xl px-4 py-3 text-sm bg-white";
const btn = "bg-brand text-white font-bold px-5 py-3 rounded-full text-sm disabled:opacity-50";
const ghost = "border rounded-full px-4 py-2 text-sm font-bold bg-white";

async function readImage(file: File, allowPdf = false): Promise<string> {
  const types = allowPdf ? ["image/jpeg", "image/png", "image/webp", "application/pdf"] : ["image/jpeg", "image/png", "image/webp"];
  if (!types.includes(file.type)) throw new Error("format");
  if (file.size > 5 * 1024 * 1024) throw new Error("5MB");
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function IdentityForm({ zh, agent }: any) {
  const router = useRouter();
  const [documentType, setDocumentType] = useState(agent.documentType || "cpf");
  const [document, setDocument] = useState(agent.document || "");
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const isCompany = documentType === "cnpj";
  const slots = isCompany ? [
    { key: "cartao", pdf: true, zh: "Cartão CNPJ（公司注册卡，图片/PDF）", pt: "Cartão CNPJ (imagem/PDF)" },
    { key: "contrato", pdf: true, zh: "Contrato Social（公司章程/营业执照，图片/PDF）", pt: "Contrato Social (imagem/PDF)" },
    { key: "front", pdf: false, zh: "法人证件正面（RG/CNH/RNE/CRNM）", pt: "Documento do representante legal — frente (RG/CNH/RNE/CRNM)" },
    { key: "back", pdf: false, zh: "法人证件反面", pt: "Documento do representante legal — verso" },
  ] : [
    { key: "front", pdf: false, zh: "个人证件正面（RG/CNH/RNE/CRNM）", pt: "Documento pessoal — frente (RG/CNH/RNE/CRNM)" },
    { key: "back", pdf: false, zh: "个人证件反面", pt: "Documento pessoal — verso" },
  ];
  return (
    <form className="border rounded-3xl p-5 bg-white space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      for (const slot of slots) if (!files[slot.key]) { setMsg(zh ? `请上传：${slot.zh}` : `Envie: ${slot.pt}`); return; }
      setBusy(true); setMsg("");
      try {
        const body: any = { action: "identity.submit", documentType, document,
          identityImageData: await readImage(files.front!), identityImageName: files.front!.name,
          identityBackData: await readImage(files.back!) };
        if (isCompany) { body.cartaoCnpjData = await readImage(files.cartao!, true); body.contratoSocialData = await readImage(files.contrato!, true); }
        const d = await callApi("/api/agent", body);
        if (d.ok) { setMsg(zh ? "已提交审核" : "Enviado para análise"); router.refresh(); }
        else setMsg(d.error || "");
      } catch { setMsg(zh ? "文件需为 JPG/PNG/WebP（公司文件可 PDF）且不超过 5MB" : "JPG/PNG/WebP (PDF p/ empresa) até 5MB"); }
      setBusy(false);
    }}>
      <div>
        <h2 className="font-black text-lg">{zh ? "提交实名资料" : "Enviar verificação"}</h2>
        <p className="text-sm text-gray-500 mt-1">{zh ? "个人选 CPF，上传证件正反面；公司选 CNPJ，上传 Cartão CNPJ、Contrato Social 和法人证件正反面。审核通过前不能铺货、公开店铺或提现。" : "Pessoa física: CPF + frente e verso do documento. Empresa: CNPJ + Cartão CNPJ, Contrato Social e documento do representante (frente e verso)."}</p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="CPF CNPJ">
        {(["cpf", "cnpj"] as const).map((type) => (
          <button type="button" key={type} onClick={() => { setDocumentType(type); setFiles({}); }}
            className={`py-3 rounded-2xl border font-black ${documentType === type ? "bg-brand text-white border-brand" : "bg-white"}`}>{type === "cpf" ? (zh ? "个人 CPF" : "Pessoa física · CPF") : (zh ? "公司 CNPJ" : "Empresa · CNPJ")}</button>
        ))}
      </div>
      <input required inputMode="numeric" className={input} value={document} onChange={(e) => setDocument(e.target.value)}
        placeholder={documentType === "cpf" ? "CPF · 000.000.000-00" : "CNPJ · 00.000.000/0001-00"} />
      {slots.map((slot) => (
        <label key={slot.key} className="block border border-dashed rounded-2xl p-4 text-sm bg-cream cursor-pointer">
          <span className="font-bold">📷 {zh ? slot.zh : slot.pt} <span className="text-red-600">*</span></span>
          <input required type="file" accept={slot.pdf ? "image/jpeg,image/png,image/webp,application/pdf" : "image/jpeg,image/png,image/webp"} className="block mt-3 w-full text-sm"
            onChange={(e) => setFiles({ ...files, [slot.key]: e.target.files?.[0] || null })} />
          {files[slot.key] && <span className="block mt-2 text-green-700 break-all">✓ {files[slot.key]!.name}</span>}
        </label>
      ))}
      {msg && <p className="text-sm font-bold text-brand">{msg}</p>}
      <button disabled={busy} className={btn}>{busy ? (zh ? "提交中..." : "Enviando...") : (zh ? "提交实名审核" : "Enviar para análise")}</button>
    </form>
  );
}

export function DomainForm({ zh, agent, cnameTarget, aTarget }: any) {
  const router = useRouter();
  const [domain, setDomain] = useState(agent.customDomain || "");
  const [busy, setBusy] = useState(false);
  const locked = agent.identityStatus !== "approved" || agent.status !== "approved";
  return (
    <div className="space-y-4">
      <form className="border rounded-3xl p-5 bg-white space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const d = await callApi("/api/agent", { action: "domain.submit", domain });
        setBusy(false); if (d.ok) router.refresh();
      }}>
        <div>
          <h2 className="font-black text-lg">{zh ? "绑定自己的域名" : "Conectar meu domínio"}</h2>
          <p className="text-sm text-gray-500 mt-1">{zh ? "例如 www.minhaloja.com.br。提交后商家审核，DNS 生效并配置 HTTPS 后，顾客打开你的域名就是你的独立代理网站。" : "Ex.: www.minhaloja.com.br. Após aprovação, DNS e HTTPS, seu domínio abre sua loja independente."}</p>
        </div>
        {locked && <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-sm font-bold">🔒 {zh ? "实名和代理审核通过后才能绑定域名。" : "Aprove identidade e cadastro antes de conectar o domínio."}</div>}
        <input required disabled={locked} className={input} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="www.minhaloja.com.br" />
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || locked} className={btn}>{zh ? "提交域名审核" : "Enviar domínio"}</button>
          {agent.customDomain && <button type="button" className={ghost} onClick={async () => {
            if (!confirm(zh ? "确认解除域名绑定？" : "Remover domínio?")) return;
            const d = await callApi("/api/agent", { action: "domain.remove" }); if (d.ok) router.refresh();
          }}>{zh ? "解除绑定" : "Remover"}</button>}
        </div>
      </form>
      <section className="border rounded-3xl p-5 bg-cream text-sm space-y-3">
        <h2 className="font-black">{zh ? "DNS 设置指引" : "Configuração DNS"}</h2>
        <p>{zh ? "在你的域名服务商后台添加下面任意一种记录（推荐 CNAME），等待生效后通知商家审核开通 HTTPS：" : "No provedor do domínio, adicione um registro abaixo (CNAME recomendado):"}</p>
        <div className="bg-white rounded-2xl p-4 overflow-x-auto">
          <table className="w-full text-left min-w-[520px]"><thead><tr className="text-gray-400"><th className="py-1">{zh ? "类型" : "Tipo"}</th><th>{zh ? "主机记录" : "Nome"}</th><th>{zh ? "指向" : "Destino"}</th></tr></thead>
          <tbody>
            <tr className="border-t"><td className="py-2 font-bold">CNAME</td><td>www</td><td className="break-all">{cnameTarget}</td></tr>
            {aTarget && <tr className="border-t"><td className="py-2 font-bold">A</td><td>@</td><td>{aTarget}</td></tr>}
          </tbody></table>
        </div>
        <p className="text-gray-500">{zh ? "根域名不能加 CNAME 时，用 A 记录指向服务器 IP，并把 www CNAME 到主站；HTTPS 证书由商家在服务器/云平台为该域名签发。" : "Se o domínio raiz não aceitar CNAME, use A para o IP do servidor e CNAME em www. O certificado HTTPS é emitido pela loja."}</p>
      </section>
    </div>
  );
}

const CHANNEL_META: Record<string, [string, string, string]> = {
  whatsapp: ["WhatsApp", "5511999999999", "https://wa.me/5511999999999"],
  instagram: ["Instagram", "@minhaloja", "https://instagram.com/minhaloja"],
  facebook: ["Facebook", "Minha Loja", "https://facebook.com/minhaloja"],
  tiktok: ["TikTok", "@minhaloja", "https://tiktok.com/@minhaloja"],
  google: ["Google", "Minha Loja no Google", "https://g.page/minhaloja"],
};

export function ChannelBinding({ zh, channels }: any) {
  const router = useRouter();
  const byChannel = Object.fromEntries((channels || []).map((c: any) => [c.channel, c]));
  const [forms, setForms] = useState<any>(() => Object.fromEntries(Object.keys(CHANNEL_META).map((ch) => [ch, {
    accountName: byChannel[ch]?.accountName || "", accountUrl: byChannel[ch]?.accountUrl || "" }])));
  return (
    <section className="border rounded-3xl p-5 bg-white space-y-4">
      <div>
        <h2 className="font-black text-lg">{zh ? "绑定我的推广账号" : "Conectar minhas contas"}</h2>
        <p className="text-sm text-gray-500">{zh ? "先绑账号，再一键转发素材。不要填写平台密码；官方 API 发布权限由总部统一配置。" : "Conecte suas contas e compartilhe materiais. Nunca informe senha; APIs oficiais são configuradas pela central."}</p>
      </div>
      {Object.entries(CHANNEL_META).map(([channel, [name, namePh, urlPh]]) => (
        <form key={channel} className="grid md:grid-cols-[130px_1fr_1.4fr_auto] gap-2 items-center border-t pt-3"
          onSubmit={async (e) => { e.preventDefault(); const d = await callApi("/api/agent", { action: "channel.save", channel, ...forms[channel] }); if (d.ok) router.refresh(); }}>
          <b className="text-sm">{name} {byChannel[channel] && <span className="text-green-700 text-xs">✓ {zh ? "已绑定" : "conectado"}</span>}</b>
          <input className={input} placeholder={namePh} value={forms[channel].accountName}
            onChange={(e) => setForms({ ...forms, [channel]: { ...forms[channel], accountName: e.target.value } })} />
          <input className={input} placeholder={urlPh} value={forms[channel].accountUrl}
            onChange={(e) => setForms({ ...forms, [channel]: { ...forms[channel], accountUrl: e.target.value } })} />
          <div className="flex gap-2">
            <button className={btn}>{zh ? "保存" : "Salvar"}</button>
            {byChannel[channel] && <button type="button" className={ghost} onClick={async () => {
              const d = await callApi("/api/agent", { action: "channel.delete", channel }); if (d.ok) router.refresh();
            }}>{zh ? "解绑" : "Remover"}</button>}
          </div>
        </form>
      ))}
    </section>
  );
}

export function TaskChecklist({ zh, tasks, completed }: any) {
  const router = useRouter();
  const done = new Set(completed || []);
  return (
    <section className="border rounded-3xl p-5 bg-white space-y-3">
      <h2 className="font-black text-lg">{zh ? "不会推广？照着做" : "Não sabe divulgar? Siga o passo a passo"}</h2>
      {tasks.map((task: any) => {
        const key = `${task.key}:${task.date}`;
        const isDone = done.has(key) || task.autoDone;
        return (
          <div key={key} className="flex gap-3 items-start border-t pt-3 text-sm">
            <button aria-label={task.title} disabled={task.autoDone} onClick={async () => {
              const d = await callApi("/api/agent", { action: "task.toggle", taskKey: task.key, taskDate: task.date });
              if (d.ok) router.refresh();
            }} className={`w-7 h-7 shrink-0 rounded-full border font-black ${isDone ? "bg-green-600 text-white border-green-600" : "bg-white"}`}>{isDone ? "✓" : ""}</button>
            <div className="flex-1 min-w-0"><b className={isDone ? "line-through text-gray-400" : ""}>{task.title}</b>
              <p className="text-gray-500 mt-0.5">{task.desc}</p></div>
            {task.href && <a href={task.href} className="text-brand font-bold whitespace-nowrap">{zh ? "去完成" : "Fazer"} →</a>}
          </div>
        );
      })}
    </section>
  );
}

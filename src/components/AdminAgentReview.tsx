"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";

export default function AdminAgentReview({ agent }: any) {
  const router = useRouter();
  const [identityReason, setIdentityReason] = useState("");
  const [domainReason, setDomainReason] = useState(""); const [faceReason, setFaceReason] = useState(""); const [faceScore, setFaceScore] = useState("");
  const act = async (body: any) => { const d = await callApi("/api/admin", body); if (d.ok) router.refresh(); };
  const input = "border rounded-full px-3 py-1 text-sm flex-1 min-w-[180px]";
  const primary = "text-sm bg-brand text-white font-bold rounded-full px-3 py-1";
  const ghost = "text-sm border rounded-full px-3 py-1 bg-white";
  return (
    <div className="space-y-3">
      <div className="bg-cream rounded-2xl p-3 space-y-2">
        <div className="flex flex-wrap gap-2 items-center">
          <b>实名审核</b><span>{agent.documentType?.toUpperCase() || "-"} · {agent.document || "-"}</span>
          <span className="font-bold">{agent.identityStatus}</span>
          <span className="text-xs font-bold">{agent.documentType === "cnpj" ? "公司实名" : "个人实名"}</span>
          {!agent.identityDocument && <span className="text-red-600">未上传证件</span>}
        </div>
        {agent.identityRejectReason && <p className="text-red-600">驳回原因：{agent.identityRejectReason}</p>}
        {agent.identityDocument && <div className="flex gap-3 flex-wrap">
          {(agent.documentType === "cnpj" ? [
            ["cartao", "Cartão CNPJ", agent.identityDocument.cartaoCnpjMime],
            ["contrato", "Contrato Social", agent.identityDocument.contratoSocialMime],
            ["front", "法人证件正面", agent.identityDocument.mimeType],
            ["back", "法人证件反面", agent.identityDocument.backMime],
          ] : [
            ["front", "证件正面", agent.identityDocument.mimeType],
            ["back", "证件反面", agent.identityDocument.backMime],
          ]).map(([type, label, mime]: any) => (
            <figure key={type} className="text-center w-36">
              {mime ? (mime === "application/pdf"
                ? <a href={`/api/admin/identity-image?id=${agent.id}&type=${type}`} target="_blank" rel="noreferrer" className="flex h-44 items-center justify-center rounded-xl border bg-white font-black text-brand">PDF 查看</a>
                : <a href={`/api/admin/identity-image?id=${agent.id}&type=${type}`} target="_blank" rel="noreferrer"><img src={`/api/admin/identity-image?id=${agent.id}&type=${type}`} alt={label} className="w-36 h-44 object-cover rounded-xl border bg-white" /></a>)
              : <div className="flex h-44 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 font-bold">未上传</div>}
              <figcaption className="text-xs mt-1">{label}</figcaption>
            </figure>
          ))}
        </div>}
        <div className="flex flex-wrap gap-2">
          <button className={primary} onClick={() => act({ action: "agent.identity.review", id: agent.id, status: "approved" })}>实名通过</button>
          <input className={input} placeholder="驳回原因（必填）" value={identityReason} onChange={(e) => setIdentityReason(e.target.value)} />
          <button className={ghost} onClick={() => act({ action: "agent.identity.review", id: agent.id, status: "needs_supplement", reason: identityReason })}>需补充资料</button>
          <button className={ghost} onClick={() => act({ action: "agent.identity.review", id: agent.id, status: "rejected", reason: identityReason })}>实名未通过</button>
        </div>
      </div>
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 space-y-2">
        <div className="flex flex-wrap gap-2 items-center"><b>人脸认证</b>
          <span className="font-bold">{agent.faceStatus || "none"}</span>
          <span>比对分数：{agent.faceScore ?? "-"}</span><span>活体：{agent.livenessResult || "-"}</span>
          <span>服务商：{!agent.faceProvider || agent.faceProvider === "manual" ? "人工审核（第三方活体未接入）" : agent.faceProvider}</span>
          {agent.biometricConsentAt && <span className="text-xs text-gray-500">LGPD同意 {new Date(agent.biometricConsentAt).toLocaleDateString()}</span>}</div>
        {agent.faceRejectReason && <p className="text-red-600">驳回原因：{agent.faceRejectReason}</p>}
        <div className="flex gap-3 flex-wrap">
          <figure className="text-center w-36">{agent.identityDocument?.mimeType
            ? <img src={`/api/admin/identity-image?id=${agent.id}`} alt="证件照" className="w-36 h-44 object-cover rounded-xl border bg-white" />
            : <div className="flex h-44 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 font-bold">未上传</div>}
            <figcaption className="text-xs mt-1">{agent.documentType === "cnpj" ? "法人证件正面" : "证件正面"}</figcaption></figure>
          <figure className="text-center w-36">{agent.identityDocument?.selfieMime
            ? <img src={`/api/admin/identity-image?id=${agent.id}&type=selfie`} alt="人脸自拍" className="w-36 h-44 object-cover rounded-xl border bg-white" />
            : <div className="flex h-44 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 font-bold">未上传</div>}
            <figcaption className="text-xs mt-1">人脸自拍（双照对照）</figcaption></figure>
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="border rounded-full px-3 py-1 text-sm w-28" placeholder="比对分数" value={faceScore} onChange={e => setFaceScore(e.target.value)} />
          <button className={primary} onClick={() => act({ action: "agent.face.review", id: agent.id, status: "passed", score: faceScore })}>人脸通过</button>
          <input className={input} placeholder="人脸驳回原因（必填）" value={faceReason} onChange={e => setFaceReason(e.target.value)} />
          <button className={ghost} onClick={() => act({ action: "agent.face.review", id: agent.id, status: "failed", reason: faceReason })}>人脸驳回</button>
        </div>
      </div>
      <div className="bg-white border rounded-2xl p-3 space-y-2">
        <div className="flex flex-wrap gap-2 items-center">
          <b>独立域名</b><span className="break-all">{agent.customDomain || "未提交"}</span>
          <span>审核：{agent.domainStatus}</span><span>HTTPS：{agent.sslStatus}</span>
        </div>
        {agent.domainRejectReason && <p className="text-red-600">驳回原因：{agent.domainRejectReason}</p>}
        {agent.customDomain && <div className="flex flex-wrap gap-2">
          <button className={primary} onClick={() => act({ action: "agent.domain.review", id: agent.id, status: "approved" })}>域名通过</button>
          <input className={input} placeholder="域名驳回原因（必填）" value={domainReason} onChange={(e) => setDomainReason(e.target.value)} />
          <button className={ghost} onClick={() => act({ action: "agent.domain.review", id: agent.id, status: "rejected", reason: domainReason })}>域名驳回</button>
          <button className={ghost} onClick={() => act({ action: "agent.domain.ssl", id: agent.id, sslStatus: "active" })}>标记 HTTPS 已生效</button>
          <button className={ghost} onClick={() => act({ action: "agent.domain.ssl", id: agent.id, sslStatus: "failed" })}>HTTPS 失败</button>
        </div>}
      </div>
    </div>
  );
}

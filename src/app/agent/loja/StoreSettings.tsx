"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi, CopyBtn } from "@/components/AdminUI";
import { STORE_TEMPLATES, templateById } from "@/lib/templates";
export default function StoreSettings({ agent, zh }: any) {
  const router = useRouter();
  const [pixPassword, setPixPassword] = useState("");
  const [f, setF] = useState({ storeName: agent.storeName, template: agent.template, avatarUrl: agent.avatarUrl || "", pixKey: agent.pixKey || "", announcementPt: agent.announcementPt || "", announcementZh: agent.announcementZh || "", whatsapp: agent.whatsapp || "" });
  const site = typeof location !== "undefined" ? location.origin : "";
  return (
    <section className="border rounded-2xl p-4 bg-white space-y-4">
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <span className="flex-1 break-all">{zh ? "专属店铺链接" : "Link da loja"}: <b>{site}/loja/{agent.slug}</b></span>
        <CopyBtn text={`${site}/loja/${agent.slug}`} label={zh ? "复制" : "Copiar"} />
        <a href={`/loja/${agent.slug}`} target="_blank" className="border rounded-full px-3 py-1">{zh ? "预览" : "Ver loja"}</a>
        <a href={`/loja/${agent.slug}/poster`} target="_blank" className="border rounded-full px-3 py-1">{zh ? "分享海报" : "Cartaz"}</a>
      </div>
      <div>
        <div className="font-bold text-sm mb-2">{zh ? "店铺模板库（10套大气模板，点选即切换）" : "Modelos da loja (10 temas, toque para trocar)"}</div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {STORE_TEMPLATES.map(tpl => {
            const current = templateById(f.template).id === tpl.id;
            return (
            <div key={tpl.id} className={`border-2 rounded-2xl overflow-hidden ${current ? "border-brand shadow-md" : "border-gray-200"}`}>
              <button className="block w-full text-left" onClick={async () => {
                setF({ ...f, template: tpl.id });
                const d = await callApi("/api/agent", { action: "store.update", template: tpl.id });
                if (d.ok) router.refresh();
              }}>
                <div className="p-3 min-h-[92px]" style={{ background: tpl.bg, color: tpl.fg }}>
                  <div className="text-[9px] font-bold tracking-[0.25em]" style={{ color: tpl.accent }}>PEIRUMAN</div>
                  <div className="font-black leading-tight mt-1">{zh ? tpl.nameZh : tpl.namePt}</div>
                  <span className="inline-block mt-2 text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: tpl.accent, color: tpl.accentFg }}>
                    {zh ? "立即选购" : "Comprar"}</span>
                </div>
                <div className="p-2.5 bg-white">
                  <div className="font-black text-sm">{zh ? tpl.nameZh : tpl.namePt}</div>
                  <div className="text-[11px] text-gray-500 leading-snug">{zh ? tpl.descZh : tpl.descPt}</div>
                  {current && <div className="text-[11px] text-brand font-bold mt-1">✓ {zh ? "当前模板" : "Atual"}</div>}
                </div>
              </button>
              <a href={`/loja/${agent.slug}?template=${tpl.id}`} target="_blank" className="block text-center text-[11px] border-t py-1.5 hover:bg-cream">
                {zh ? "预览效果 ↗" : "Pré-visualizar ↗"}</a>
            </div>); })}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm">{zh ? "店铺名" : "Nome da loja"}<input className="w-full border rounded-xl px-3 py-2 mt-1" value={f.storeName} onChange={e => setF({ ...f, storeName: e.target.value })} /></label>
        <label className="text-sm">{zh ? "头像URL" : "Avatar URL"}<input className="w-full border rounded-xl px-3 py-2 mt-1" value={f.avatarUrl} onChange={e => setF({ ...f, avatarUrl: e.target.value })} /></label>
        <label className="text-sm">Pix {zh ? "收款键（修改须密码二次验证+商家审核）" : "Chave Pix (troca exige senha + aprovação)"}<input className="w-full border rounded-xl px-3 py-2 mt-1" value={f.pixKey} onChange={e => setF({ ...f, pixKey: e.target.value })} /></label>
        {f.pixKey !== (agent.pixKey || "") && <label className="text-sm">{zh ? "登录密码（二次验证）" : "Sua senha (confirmação)"}<input type="password" autoComplete="current-password" className="w-full border rounded-xl px-3 py-2 mt-1" value={pixPassword} onChange={e => setPixPassword(e.target.value)} /></label>}
        <label className="text-sm">{zh ? "客服 WhatsApp" : "WhatsApp de atendimento"}<input className="w-full border rounded-xl px-3 py-2 mt-1" placeholder="5511999999999" value={f.whatsapp} onChange={e => setF({ ...f, whatsapp: e.target.value })} /></label>
        <label className="text-sm">{zh ? "店铺公告（葡语）" : "Aviso da loja"}<input className="w-full border rounded-xl px-3 py-2 mt-1" value={f.announcementPt} onChange={e => setF({ ...f, announcementPt: e.target.value })} /></label>
        <label className="text-sm">{zh ? "店铺公告（中文）" : "Aviso (chinês)"}<input className="w-full border rounded-xl px-3 py-2 mt-1" value={f.announcementZh} onChange={e => setF({ ...f, announcementZh: e.target.value })} /></label>
      </div>
      <button className="bg-brand text-white font-bold px-6 py-3 rounded-full" onClick={async () => {
        const d = await callApi("/api/agent", { action: "store.update", ...f, currentPassword: pixPassword || undefined });
        if (d.ok) { alert(zh ? "已保存" : "Salvo!"); router.refresh(); }
      }}>{zh ? "保存店铺设置" : "Salvar"}</button>
    </section>
  );
}

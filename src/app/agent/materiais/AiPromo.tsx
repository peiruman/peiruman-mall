"use client";
// 文案生成（模板/AI）：商家配置了 AI 接口走真 AI，未配置走本地模板，结果标注 source。
// BatchDownload：素材中心批量下载小组件（勾选多个媒体文件逐个触发下载），供 server 页引用。
import { useState } from "react";
import { callApi, CopyBtn } from "@/components/AdminUI";

const PenIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0">
    <path d="M12 20h9" strokeLinecap="round" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" strokeLinejoin="round" />
  </svg>
);
const DownloadIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0">
    <path d="M12 3v12m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" />
  </svg>
);

export default function AiPromo({ products, zh }: any) {
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="border border-neutral-200 rounded-2xl p-4 bg-cream space-y-3">
      <div className="font-black flex items-center gap-2">{PenIcon}
        {zh ? "文案生成（模板 / AI）" : "Gerar textos (modelo / IA)"}</div>
      <p className="text-xs text-neutral-500">
        {zh ? "选产品生成葡语标题、文案和标签。商家配置 AI 接口后走真 AI，未配置时用本地模板，结果下方会标注来源。"
            : "Escolha um produto para gerar títulos, legenda e hashtags em português. A fonte (IA ou modelo local) aparece no resultado."}
      </p>
      <div className="flex gap-2 flex-wrap">
        <select value={productId} onChange={e => setProductId(e.target.value)}
          className="border border-neutral-300 rounded-full px-4 py-2 text-sm flex-1 min-w-[180px] bg-white outline-none">
          {products.length === 0 && <option value="">{zh ? "暂无产品" : "Sem produtos"}</option>}
          {products.map((p: any) => <option key={p.id} value={p.id}>{zh ? p.nameZh : p.namePt}</option>)}
        </select>
        <button disabled={busy || !productId} className="bg-neutral-900 text-white font-bold px-5 py-2 rounded-full text-sm disabled:opacity-40"
          onClick={async () => {
            const p = products.find((x: any) => x.id === productId);
            setBusy(true);
            const d = await callApi("/api/ai", { action: "promo-copy", namePt: p?.namePt });
            setBusy(false);
            if (d.ok) setResult(d);
          }}>{busy ? "..." : (zh ? "生成文案" : "Gerar")}</button>
      </div>
      {result && <div className="bg-white rounded-2xl p-4 text-sm space-y-2 border border-neutral-100">
        {result.titles?.map((t: string, i: number) => (
          <div key={i} className="flex gap-2 items-center"><span className="flex-1 min-w-0 font-semibold break-words">{t}</span><CopyBtn text={t} label={zh ? "复制" : "Copiar"} /></div>))}
        {result.caption && <div className="flex gap-2 items-start"><p className="flex-1 min-w-0 whitespace-pre-line break-words">{result.caption}</p><CopyBtn text={result.caption} label={zh ? "复制" : "Copiar"} /></div>}
        {result.tags?.length > 0 && <div className="flex gap-2 items-center"><p className="flex-1 min-w-0 text-neutral-700 break-words">{result.tags.join(" ")}</p><CopyBtn text={result.tags.join(" ")} label={zh ? "复制" : "Copiar"} /></div>}
        <p className="text-xs text-neutral-400">
          {result.source === "ai-api"
            ? (zh ? "来源：AI 接口生成（source: ai-api）" : "Fonte: IA (ai-api)")
            : (zh ? "来源：本地模板生成（商家配置 AI 接口后走真 AI）" : "Fonte: modelo local (IA não configurada)")}
        </p>
      </div>}
    </section>
  );
}

/* 批量下载：勾选多个媒体文件，逐个触发浏览器下载（跨域文件可能改为新标签打开，属浏览器限制） */
export function BatchDownload({ items, zh }: { items: { url: string; label: string }[]; zh: boolean }) {
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  if (!items.length) return null;
  const toggle = (url: string) => setChecked(c => c.includes(url) ? c.filter(u => u !== url) : [...c, url]);
  const download = async () => {
    const urls = items.filter(i => checked.includes(i.url)).map(i => i.url);
    for (const url of urls) {
      const a = document.createElement("a");
      a.href = url; a.download = ""; a.target = "_blank"; a.rel = "noreferrer";
      document.body.appendChild(a); a.click(); a.remove();
      await new Promise(r => setTimeout(r, 450)); // 逐个触发，避免浏览器拦截
    }
    setNote(zh ? `已逐个触发 ${urls.length} 个下载；若浏览器拦截多文件下载，请允许本站下载多个文件，或逐个点下方链接。`
               : `${urls.length} downloads iniciados. Se o navegador bloquear, permita vários downloads ou use os links abaixo.`);
  };
  return (
    <section className="border border-neutral-200 rounded-2xl p-4 bg-white space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-black flex items-center gap-2">{DownloadIcon}{zh ? "批量下载" : "Baixar em lote"}</span>
        <span className="text-xs text-neutral-400">{zh ? `共 ${items.length} 个媒体文件` : `${items.length} arquivos`}</span>
        <button onClick={() => setChecked(checked.length === items.length ? [] : items.map(i => i.url))}
          className="text-xs border border-neutral-300 rounded-full px-3 py-1 font-bold ml-auto">
          {checked.length === items.length ? (zh ? "取消全选" : "Limpar") : (zh ? "全选" : "Selecionar tudo")}</button>
        <button disabled={!checked.length} onClick={download}
          className="text-xs bg-neutral-900 text-white rounded-full px-4 py-1.5 font-black disabled:opacity-40">
          {zh ? `下载所选（${checked.length}）` : `Baixar selecionados (${checked.length})`}</button>
      </div>
      <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 max-h-56 overflow-auto pr-1">
        {items.map(i => (
          <label key={i.url} className="flex items-center gap-2 text-xs min-w-0 cursor-pointer">
            <input type="checkbox" checked={checked.includes(i.url)} onChange={() => toggle(i.url)} className="shrink-0" />
            <span className="truncate flex-1">{i.label}</span>
            <a href={i.url} download target="_blank" rel="noreferrer" className="text-neutral-400 underline shrink-0"
              onClick={e => e.stopPropagation()}>{zh ? "下载" : "baixar"}</a>
          </label>))}
      </div>
      {note && <p className="text-xs text-neutral-500">{note}</p>}
    </section>
  );
}

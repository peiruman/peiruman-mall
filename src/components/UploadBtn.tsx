"use client";
import { useRef, useState } from "react";
// 图片/视频上传按钮（转 data URL 调 /api/upload）
export default function UploadBtn({ accept, label, onUrl }: { accept: string; label: string; onUrl: (url: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return <>
    <input ref={ref} type="file" accept={accept} className="hidden" onChange={async e => {
      const file = e.target.files?.[0]; if (!file) return;
      setBusy(true);
      const dataUrl = await new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
      const d = await (await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl }) })).json();
      setBusy(false);
      if (d.ok) onUrl(d.url); else alert(d.error || "Erro no upload");
    }} />
    <button type="button" disabled={busy} onClick={() => ref.current?.click()}
      className="border rounded-full px-3 py-1.5 text-sm bg-white disabled:opacity-50">{busy ? "上传中..." : label}</button>
  </>;
}

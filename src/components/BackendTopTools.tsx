"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function BackendTopTools({ base }: { base: string }) {
  const [q, setQ] = useState(""); const [results, setResults] = useState<any[]>([]); const [unread, setUnread] = useState(0);
  useEffect(() => { const load = () => fetch("/api/backend/notifications").then(r => r.json()).then(d => setUnread(d.unread || 0)).catch(() => {});
    load(); const iv = setInterval(load, 45000); const onRead = (e: any) => { if (typeof e.detail?.unread === "number") setUnread(e.detail.unread); else load(); }; window.addEventListener("pm-notifications-read", onRead); return () => { clearInterval(iv); window.removeEventListener("pm-notifications-read", onRead); }; }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("backend-search")?.focus(); } if (e.key === "Escape") setResults([]); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => fetch(`/api/backend/search?q=${encodeURIComponent(q)}`).then(r => r.json()).then(d => setResults(d.results || [])).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  return <div className="flex items-center gap-2 ml-auto">
    <div className="relative hidden md:block">
      <input id="backend-search" value={q} onChange={e => setQ(e.target.value)} placeholder="搜索订单/产品/代理 Buscar…"
        className="border border-neutral-300 rounded-full px-5 py-2 text-sm w-56 bg-neutral-100 outline-none focus:w-72 focus:bg-white focus:border-black transition-all" />
      {results.length > 0 && <div className="absolute right-0 top-11 w-80 bg-white rounded-lg shadow-xl border border-neutral-200 p-2 z-50">
        {results.map((r, i) => <Link key={i} href={r.href} onClick={() => { setQ(""); setResults([]); }} className="block px-3 py-2 rounded-md hover:bg-neutral-100 text-sm">
          <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-neutral-500">{r.type}</span><br />{r.label}</Link>)}
      </div>}
    </div>
    <Link href={`${base}/notificacoes`} className="relative text-[11px] font-bold uppercase tracking-[0.15em] border border-neutral-300 text-black rounded-full px-4 py-2 bg-white hover:bg-black hover:text-white transition">通知{unread > 0 && <span className="absolute -top-1.5 -right-1.5 bg-black text-white text-[10px] rounded-full px-1.5 py-0.5">{unread}</span>}
    </Link>
    <Link href={`${base}/ajuda`} className="text-[11px] font-bold uppercase tracking-[0.15em] border border-neutral-300 text-black rounded-full px-4 py-2 bg-white hover:bg-black hover:text-white transition">帮助</Link>
  </div>;
}

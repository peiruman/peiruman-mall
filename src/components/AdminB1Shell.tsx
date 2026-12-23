"use client";
// B1 商家后台外壳：桌面左导航（十大中心二级菜单）+顶栏；手机顶栏一行+底栏五入口+侧滑抽屉。
// 只换壳与导航，业务页面/旧路由/权限过滤（layout 服务端完成）不变；代理后台仍用 AdminShell。
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

export type B1Item = { href: string; label: string; labelAlt: string; kw: string; gold?: boolean };
export type B1Center = { id: string; title: string; titleAlt: string; icon: string; items: B1Item[] };
export type B1Extra = { href: string; label: string; labelAlt: string; kw: string; center: string };

const ICONS: Record<string, JSX.Element> = {
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  store: <><path d="M4 9.5L5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12.5V20h13v-7.5M9.5 20v-5h5v5" /></>,
  box: <><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" /></>,
  receipt: <><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3z" /><path d="M9 8h6M9 12h6" /></>,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 20c.9-3 3-4.5 5.5-4.5S13.6 17 14.5 20" /><path d="M16 5.6a3.2 3.2 0 0 1 0 5.8M17.8 15.7c1.6.7 2.7 2.1 3.2 4.3" /></>,
  wallet: <><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9z" /><path d="M4 10h16M16.5 15h.01" /></>,
  warehouse: <><path d="M3.5 20V9L12 4l8.5 5v11" /><path d="M7 20v-7h10v7M7 16.5h10" /></>,
  megaphone: <><path d="M4 11v3l11 4.5v-13L4 10v1z" /><path d="M7 14.5V19a1.5 1.5 0 0 0 3 0v-3.2M18.5 9.5a4 4 0 0 1 0 5" /></>,
  user: <><circle cx="12" cy="8" r="3.6" /><path d="M5 20.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18" /></>,
  bell: <><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15L6 16z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  chevron: <><path d="M9 6l6 6-6 6" /></>,
  star: <><path d="M12 4l2.3 4.9 5.4.7-3.9 3.7 1 5.3L12 16l-4.8 2.6 1-5.3L4.3 9.6l5.4-.7L12 4z" /></>,
  home: <><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V21h13V9.5" /><path d="M9.5 21v-6h5v6" /></>,
  logout: <><path d="M14 4h5v16h-5" /><path d="M10.5 8L6 12l4.5 4M6 12h11" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5z" /></>,
  dots: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
};
function Icon({ name, size = 19, filled }: { name: string; size?: number; filled?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">{ICONS[name]}</svg>;
}

export default function AdminB1Shell({ zh, email, centers, searchExtras, children }: {
  zh: boolean; email: string; centers: B1Center[]; searchExtras: B1Extra[]; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [favs, setFavs] = useState<string[]>([]);
  const [openCenters, setOpenCenters] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [entityResults, setEntityResults] = useState<any[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo(() => centers.flatMap(c => c.items.map(i => ({ ...i, center: c }))), [centers]);
  const visibleHrefs = useMemo(() => new Set(allItems.map(i => i.href)), [allItems]);
  const isActive = (href: string) => href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(href + "/");
  const current = allItems.filter(i => isActive(i.href)).sort((a, b) => b.href.length - a.href.length)[0];

  useEffect(() => {
    try {
      setFavs(JSON.parse(localStorage.getItem("pm_admin_favs") || "[]"));
      const open = JSON.parse(localStorage.getItem("pm_admin_open") || "null");
      if (Array.isArray(open)) setOpenCenters(open);
    } catch {}
  }, []);
  useEffect(() => { setDrawer(false); setAccountOpen(false); setSearchOpen(false); setQ(""); }, [pathname]);
  useEffect(() => {
    if (current && !openCenters.includes(current.center.id)) setOpenCenters(prev => [...prev, current.center.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.center.id]);
  useEffect(() => {
    const load = () => fetch("/api/backend/notifications").then(r => r.json()).then(d => setUnread(d.unread || 0)).catch(() => {});
    load(); const iv = setInterval(load, 45000);
    const onRead = (e: any) => { if (typeof e.detail?.unread === "number") setUnread(e.detail.unread); else load(); };
    window.addEventListener("pm-notifications-read", onRead);
    return () => { clearInterval(iv); window.removeEventListener("pm-notifications-read", onRead); };
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(true); setTimeout(() => searchRef.current?.focus(), 30); }
      if (e.key === "Escape") { setSearchOpen(false); setDrawer(false); setAccountOpen(false); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [drawer]);
  useEffect(() => {
    if (q.trim().length < 2) { setEntityResults([]); return; }
    const t = setTimeout(() => fetch(`/api/backend/search?q=${encodeURIComponent(q.trim())}`).then(r => r.json()).then(d => setEntityResults(d.results || [])).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);

  const toggleFav = (href: string) => setFavs(prev => {
    const next = prev.includes(href) ? prev.filter(h => h !== href) : [...prev, href];
    try { localStorage.setItem("pm_admin_favs", JSON.stringify(next)); } catch {}
    return next;
  });
  const toggleCenter = (id: string) => setOpenCenters(prev => {
    const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
    try { localStorage.setItem("pm_admin_open", JSON.stringify(next)); } catch {}
    return next;
  });
  const switchLang = (l: string) => { document.cookie = `pm_lang=${l};path=/;max-age=${86400 * 365}`; try { localStorage.setItem("pm_lang", l); } catch {} location.reload(); };
  const logout = async () => {
    if (loggingOut) return; setLoggingOut(true);
    try {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      if (!r.ok) throw new Error("logout failed");
      location.href = "/conta";
    } catch { setLoggingOut(false); alert(zh ? "退出失败，请检查网络后重试。" : "Falha ao sair. Verifique a conexão e tente novamente."); }
  };

  const T = {
    favs: zh ? "收藏常用" : "Favoritos",
    searchPh: zh ? "搜索功能/商品/订单/代理/客户（Ctrl+K）" : "Buscar função/produto/pedido/revendedor/cliente (Ctrl+K)",
    func: zh ? "后台功能" : "Funções", config: zh ? "配置项" : "Configurações", data: zh ? "数据" : "Dados",
    jump: zh ? "带关键词打开列表" : "Abrir lista com o termo",
    noResult: zh ? "没有匹配的功能，换个关键词试试" : "Nenhuma função encontrada",
    store: zh ? "回商城" : "Voltar à loja", account: zh ? "账号" : "Conta",
    security: zh ? "账号安全" : "Segurança da conta", logout: zh ? "退出登录" : "Sair",
    loggingOut: zh ? "退出中…" : "Saindo…", lang: zh ? "语言" : "Idioma",
    notif: zh ? "通知" : "Notificações", menu: zh ? "打开菜单" : "Abrir menu",
    close: zh ? "关闭" : "Fechar", more: zh ? "更多" : "Mais",
    favAdd: zh ? "收藏此页" : "Favoritar", favRemove: zh ? "取消收藏" : "Remover dos favoritos",
    admin: zh ? "商家后台" : "Painel da loja",
  };

  const query = q.trim().toLowerCase();
  const match = (label: string, alt: string, kw: string) => !query || `${label} ${alt} ${kw}`.toLowerCase().includes(query);
  const funcHits = query ? allItems.filter(i => match(i.label, i.labelAlt, i.kw)).slice(0, 8) : [];
  const configHits = query ? searchExtras.filter(i => match(i.label, i.labelAlt, i.kw)).slice(0, 6) : [];
  const jumps = query ? [
    { href: `/admin/produtos?q=${encodeURIComponent(q.trim())}`, label: zh ? `在商品中搜「${q.trim()}」` : `Buscar “${q.trim()}” em produtos`, need: "/admin/produtos" },
    { href: `/admin/pedidos?q=${encodeURIComponent(q.trim())}`, label: zh ? `在订单中搜「${q.trim()}」` : `Buscar “${q.trim()}” em pedidos`, need: "/admin/pedidos" },
    { href: `/admin/agentes?q=${encodeURIComponent(q.trim())}`, label: zh ? `在代理中搜「${q.trim()}」` : `Buscar “${q.trim()}” em revendedores`, need: "/admin/agentes" },
    { href: `/admin/clientes?q=${encodeURIComponent(q.trim())}`, label: zh ? `在客户中搜「${q.trim()}」` : `Buscar “${q.trim()}” em clientes`, need: "/admin/clientes" },
  ].filter(j => visibleHrefs.has(j.need)) : [];
  const go = (href: string) => { setSearchOpen(false); setQ(""); router.push(href); };

  const searchPanel = searchOpen && (
    <div className="absolute left-0 right-0 top-full mt-2 max-h-[70dvh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl p-2 z-[60] text-left">
      {!query && <p className="px-3 py-2 text-xs text-neutral-500">{zh ? "输入功能名（如：提现、运费、NF-e）或商品/订单/代理/客户关键词" : "Digite uma função (ex.: saque, frete, NF-e) ou produto/pedido/revendedor/cliente"}</p>}
      {query && funcHits.length === 0 && configHits.length === 0 && entityResults.length === 0 && <p className="px-3 py-2 text-sm text-neutral-500">{T.noResult}</p>}
      {funcHits.length > 0 && <>
        <div className="px-3 pt-2 pb-1 text-[11px] font-black tracking-[0.14em] text-neutral-400">{T.func}</div>
        {funcHits.map(i => <button key={i.href} type="button" onClick={() => go(i.href)} className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-neutral-800 hover:bg-neutral-100 text-left">
          <Icon name={i.center.icon} size={17} /><span className="flex-1 min-w-0 truncate">{i.label}</span>
          <span className="text-[11px] font-semibold text-neutral-400 shrink-0">{i.center.title}</span></button>)}
      </>}
      {configHits.length > 0 && <>
        <div className="px-3 pt-2 pb-1 text-[11px] font-black tracking-[0.14em] text-neutral-400">{T.config}</div>
        {configHits.map((i, idx) => <button key={idx} type="button" onClick={() => go(i.href)} className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-neutral-800 hover:bg-neutral-100 text-left">
          <Icon name="gear" size={17} /><span className="flex-1 min-w-0 truncate">{i.label}</span>
          <span className="text-[11px] font-semibold text-neutral-400 shrink-0">{i.center}</span></button>)}
      </>}
      {entityResults.length > 0 && <>
        <div className="px-3 pt-2 pb-1 text-[11px] font-black tracking-[0.14em] text-neutral-400">{T.data}</div>
        {entityResults.map((r, idx) => <button key={idx} type="button" onClick={() => go(r.href)} className="w-full rounded-xl px-3 py-2.5 text-sm hover:bg-neutral-100 text-left">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">{r.type}</span><br />
          <span className="font-bold text-neutral-800">{r.label}</span></button>)}
      </>}
      {jumps.length > 0 && <>
        <div className="px-3 pt-2 pb-1 text-[11px] font-black tracking-[0.14em] text-neutral-400">{T.jump}</div>
        {jumps.map(j => <button key={j.href} type="button" onClick={() => go(j.href)} className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 text-left">
          <Icon name="search" size={16} /><span className="truncate">{j.label}</span></button>)}
      </>}
    </div>
  );

  const navList = (inDrawer: boolean) => (
    <nav aria-label={zh ? "后台导航" : "Navegação do painel"} className="px-3 pb-4">
      {favs.length > 0 && (
        <div className="mb-2">
          <div className="px-2.5 pt-3 pb-1.5 text-[11px] font-black tracking-[0.16em] text-neutral-400 flex items-center gap-1.5"><Icon name="star" size={13} />{T.favs}</div>
          {allItems.filter(i => favs.includes(i.href)).map(i => (
            <Link key={i.href} href={i.href} prefetch aria-current={isActive(i.href) ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-bold ${isActive(i.href) ? "bg-[#111] text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>
              <Icon name={i.center.icon} size={17} /><span className="flex-1 min-w-0 truncate">{i.label}</span>
              {i.gold && <span className="w-1.5 h-1.5 rounded-full bg-[#c6a15b] shrink-0" aria-hidden />}
            </Link>))}
        </div>
      )}
      {centers.map(c => {
        const open = openCenters.includes(c.id);
        const hasCurrent = current?.center.id === c.id;
        return (
          <div key={c.id} className="mt-1">
            <button type="button" onClick={() => toggleCenter(c.id)} aria-expanded={open}
              className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 ${inDrawer ? "py-3" : "py-2.5"} text-sm font-black ${hasCurrent ? "text-black" : "text-neutral-600 hover:bg-neutral-100 hover:text-black"}`}>
              <Icon name={c.icon} size={18} />
              <span className="flex-1 min-w-0 truncate text-left">{c.title}</span>
              {c.id === "agents" && <span className="w-1.5 h-1.5 rounded-full bg-[#c6a15b] shrink-0" aria-hidden />}
              <span className={`transition-transform ${open ? "rotate-90" : ""}`}><Icon name="chevron" size={15} /></span>
            </button>
            {open && (
              <div className="ml-[21px] border-l border-neutral-200 pl-2 py-0.5 space-y-0.5">
                {c.items.map(i => {
                  const active = isActive(i.href);
                  const fav = favs.includes(i.href);
                  return (
                    <div key={i.href} className={`group flex items-center rounded-xl ${active ? "bg-[#111] text-white" : "text-neutral-600 hover:bg-neutral-100 hover:text-black"}`}>
                      <Link href={i.href} prefetch aria-current={active ? "page" : undefined}
                        className={`flex-1 min-w-0 truncate px-2.5 ${inDrawer ? "py-2.5" : "py-2"} text-sm ${active ? "font-black" : "font-semibold"}`}>{i.label}</Link>
                      <button type="button" onClick={() => toggleFav(i.href)} aria-label={fav ? T.favRemove : T.favAdd} aria-pressed={fav}
                        className={`shrink-0 w-8 h-8 grid place-items-center rounded-lg ${fav ? "text-[#c6a15b]" : active ? "text-neutral-400" : "text-neutral-300 opacity-0 group-hover:opacity-100 focus:opacity-100"}`}>
                        <Icon name="star" size={15} filled={fav} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  const langSwitch = (
    <div className="flex items-center rounded-xl border border-neutral-300 overflow-hidden shrink-0" role="group" aria-label={T.lang}>
      <button type="button" onClick={() => switchLang("pt")} className={`min-h-[36px] px-3 text-xs font-extrabold ${!zh ? "bg-[#111] text-white" : "text-neutral-500 hover:text-black"}`}>PT</button>
      <button type="button" onClick={() => switchLang("zh")} className={`min-h-[36px] px-3 text-xs font-extrabold whitespace-nowrap ${zh ? "bg-[#111] text-white" : "text-neutral-500 hover:text-black"}`}>中文</button>
    </div>
  );

  const tabs = [
    { href: "/admin", label: zh ? "工作台" : "Painel", icon: "grid" },
    { href: "/admin/produtos", label: zh ? "商品" : "Produtos", icon: "box" },
    { href: "/admin/pedidos", label: zh ? "订单" : "Pedidos", icon: "receipt" },
    { href: "/admin/agentes", label: zh ? "代理" : "Revendedores", icon: "users" },
  ].filter(t => visibleHrefs.has(t.href));

  return (
    <div className="pm-admin pm-b1 bg-[#f5f5f5] min-h-screen text-[#111]">
      {/* 桌面顶栏 */}
      <header className="print:hidden hidden lg:flex sticky top-0 z-50 h-16 items-center gap-4 bg-white border-b border-neutral-200 px-6">
        <Link href="/admin" className="flex items-center gap-3 shrink-0" aria-label={T.admin}>
          <img src="/logo.png" alt="PEIRUMAN" className="h-8 w-auto" />
          <span className="leading-tight">
            <span className="block text-[15px] font-black tracking-[0.08em]">PEIRUMAN</span>
            <span className="block text-[11px] font-bold text-neutral-400">{T.admin}</span>
          </span>
        </Link>
        <div className="relative flex-1 max-w-xl mx-auto">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"><Icon name="search" size={17} /></span>
          <input ref={searchRef} value={q} onChange={e => { setQ(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)}
            onKeyDown={e => { if (e.key === "Enter" && (funcHits[0] || configHits[0] || entityResults[0])) go((funcHits[0] || configHits[0] || entityResults[0]).href); }}
            placeholder={T.searchPh} aria-label={T.searchPh}
            className="w-full h-11 rounded-xl border border-neutral-300 bg-neutral-50 pl-10 pr-4 text-sm outline-none focus:bg-white focus:border-black" />
          {searchPanel}
        </div>
        <Link href="/admin/notificacoes" aria-label={T.notif} className="relative w-11 h-11 shrink-0 grid place-items-center rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-100">
          <Icon name="bell" size={20} />
          {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 grid place-items-center rounded-full bg-[#111] text-white text-[10px] font-black">{unread > 99 ? "99+" : unread}</span>}
        </Link>
        {langSwitch}
        <a href="/" className="shrink-0 inline-flex items-center gap-1.5 h-11 rounded-xl bg-[#111] text-white px-4 text-sm font-black whitespace-nowrap"><Icon name="home" size={16} />{T.store}</a>
        <div className="relative shrink-0">
          <button type="button" onClick={() => setAccountOpen(v => !v)} aria-expanded={accountOpen} aria-label={T.account}
            className="flex items-center gap-2 h-11 rounded-xl border border-neutral-200 px-3 text-sm font-bold hover:bg-neutral-100">
            <span className="w-7 h-7 grid place-items-center rounded-full bg-[#111] text-white text-xs font-black">{(email || "A").slice(0, 1).toUpperCase()}</span>
            <span className="max-w-[160px] truncate hidden xl:block">{email}</span>
            <span className={`transition-transform ${accountOpen ? "rotate-90" : ""}`}><Icon name="chevron" size={14} /></span>
          </button>
          {accountOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 rounded-2xl border border-neutral-200 bg-white shadow-2xl p-2 z-[60]">
              <div className="px-3 py-2 text-xs text-neutral-500 break-all">{email}</div>
              <a href="/" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold hover:bg-neutral-100"><Icon name="home" size={17} />{T.store}</a>
              {visibleHrefs.has("/admin/conta") && <Link href="/admin/conta" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold hover:bg-neutral-100"><Icon name="gear" size={17} />{T.security}</Link>}
              <button type="button" onClick={logout} disabled={loggingOut} className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
                <Icon name="logout" size={17} />{loggingOut ? T.loggingOut : T.logout}</button>
            </div>
          )}
        </div>
      </header>

      {/* 手机顶栏（一行） */}
      <header className="print:hidden lg:hidden sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-neutral-200">
        <div className="h-14 px-3 flex items-center gap-1.5">
          <button type="button" onClick={() => setDrawer(true)} aria-label={T.menu} aria-expanded={drawer}
            className="w-11 h-11 shrink-0 grid place-items-center rounded-xl text-neutral-800 hover:bg-neutral-100"><Icon name="menu" size={22} /></button>
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-black tracking-[0.12em] leading-none truncate">PEIRUMAN</div>
            <div className="mt-1 text-[11px] font-bold text-neutral-400 leading-none truncate">{current ? `${current.center.title} · ${current.label}` : T.admin}</div>
          </div>
          <button type="button" onClick={() => { setSearchOpen(v => !v); setTimeout(() => searchRef.current?.focus(), 30); }} aria-label={T.searchPh} aria-expanded={searchOpen}
            className="w-11 h-11 shrink-0 grid place-items-center rounded-xl text-neutral-800 hover:bg-neutral-100"><Icon name="search" size={21} /></button>
          <Link href="/admin/notificacoes" aria-label={T.notif} className="relative w-11 h-11 shrink-0 grid place-items-center rounded-xl text-neutral-800 hover:bg-neutral-100">
            <Icon name="bell" size={21} />
            {unread > 0 && <span className="absolute top-1 right-0.5 min-w-[17px] h-[17px] px-1 grid place-items-center rounded-full bg-[#111] text-white text-[10px] font-black">{unread > 99 ? "99+" : unread}</span>}
          </Link>
          <button type="button" onClick={() => setAccountOpen(v => !v)} aria-label={T.account} aria-expanded={accountOpen}
            className="w-11 h-11 shrink-0 grid place-items-center rounded-xl hover:bg-neutral-100">
            <span className="w-8 h-8 grid place-items-center rounded-full bg-[#111] text-white text-sm font-black">{(email || "A").slice(0, 1).toUpperCase()}</span>
          </button>
        </div>
        {searchOpen && (
          <div className="relative px-3 pb-3">
            <span className="absolute left-6 top-[22px] -translate-y-1/2 text-neutral-400"><Icon name="search" size={17} /></span>
            <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && (funcHits[0] || configHits[0] || entityResults[0])) go((funcHits[0] || configHits[0] || entityResults[0]).href); }}
              placeholder={T.searchPh} aria-label={T.searchPh}
              className="w-full h-11 rounded-xl border border-neutral-300 bg-neutral-50 pl-10 pr-4 text-sm outline-none focus:bg-white focus:border-black" />
            {searchPanel}
          </div>
        )}
        {accountOpen && (
          <div className="border-t border-neutral-100 px-4 py-3 space-y-1">
            <div className="text-xs text-neutral-500 break-all pb-1">{email}</div>
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="inline-flex items-center gap-2 text-sm font-bold"><Icon name="globe" size={17} />{T.lang}</span>{langSwitch}
            </div>
            <a href="/" className="flex items-center gap-2.5 rounded-xl px-2 py-2.5 text-sm font-bold hover:bg-neutral-100"><Icon name="home" size={17} />{T.store}</a>
            {visibleHrefs.has("/admin/conta") && <Link href="/admin/conta" className="flex items-center gap-2.5 rounded-xl px-2 py-2.5 text-sm font-bold hover:bg-neutral-100"><Icon name="gear" size={17} />{T.security}</Link>}
            <button type="button" onClick={logout} disabled={loggingOut} className="w-full flex items-center gap-2.5 rounded-xl px-2 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
              <Icon name="logout" size={17} />{loggingOut ? T.loggingOut : T.logout}</button>
          </div>
        )}
      </header>

      <div className="flex w-full items-start">
        {/* 桌面左导航 */}
        <aside className="print:hidden hidden lg:block w-64 shrink-0 bg-white border-r border-neutral-200 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain">
          <div className="pt-3">{navList(false)}</div>
          <div className="px-5 pb-6 text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-400">PEIRUMAN · Brasil · Pix / Cartão / Boleto</div>
        </aside>

        <main className="flex-1 min-w-0 w-full px-4 sm:px-6 lg:px-8 py-5 lg:py-7 pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-10">
          {/* 面包屑 */}
          {current && (
            <div className="mb-4 flex items-center gap-1.5 text-[13px] font-semibold text-neutral-500 min-w-0">
              <Link href="/admin" className="hover:text-black shrink-0">{zh ? "商家后台" : "Painel"}</Link>
              <span aria-hidden className="text-neutral-300">/</span>
              <span className="truncate">{current.center.title}</span>
              <span aria-hidden className="text-neutral-300">/</span>
              <span className="text-black font-black truncate" aria-current="page">{current.label}</span>
              <button type="button" onClick={() => toggleFav(current.href)} aria-pressed={favs.includes(current.href)}
                aria-label={favs.includes(current.href) ? T.favRemove : T.favAdd} title={favs.includes(current.href) ? T.favRemove : T.favAdd}
                className={`ml-1 shrink-0 w-8 h-8 grid place-items-center rounded-lg hover:bg-neutral-200/70 ${favs.includes(current.href) ? "text-[#c6a15b]" : "text-neutral-400"}`}>
                <Icon name="star" size={16} filled={favs.includes(current.href)} />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* 手机侧滑抽屉：十大中心 */}
      {drawer && (
        <div className="lg:hidden fixed inset-0 z-[70] print:hidden" role="dialog" aria-modal="true" aria-label={T.menu}>
          <button type="button" aria-label={T.close} onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/45" />
          <div className="absolute left-0 top-0 h-full w-[86vw] max-w-[330px] bg-white shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 pt-5 pb-4 border-b border-neutral-100 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-black tracking-[0.14em]">PEIRUMAN</div>
                <div className="mt-1 text-[11px] font-bold text-neutral-400">{T.admin}</div>
                <div className="mt-2 text-xs text-neutral-500 break-all">{email}</div>
              </div>
              <button type="button" onClick={() => setDrawer(false)} aria-label={T.close}
                className="w-10 h-10 shrink-0 grid place-items-center rounded-xl text-neutral-600 hover:bg-neutral-100"><Icon name="close" size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain pt-2">{navList(true)}</div>
            <div className="border-t border-neutral-100 px-5 py-4 space-y-3" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-sm font-bold"><Icon name="globe" size={17} />{T.lang}</span>{langSwitch}
              </div>
              <a href="/" className="flex items-center gap-2.5 rounded-xl bg-[#111] px-3.5 py-3 text-sm font-bold text-white"><Icon name="home" size={17} />{T.store}</a>
              <button type="button" onClick={logout} disabled={loggingOut}
                className="w-full flex items-center gap-2.5 rounded-xl border border-red-200 px-3.5 py-3 text-sm font-bold text-red-600 disabled:opacity-50">
                <Icon name="logout" size={17} />{loggingOut ? T.loggingOut : T.logout}</button>
            </div>
          </div>
        </div>
      )}

      {/* 手机底栏：工作台/商品/订单/代理/更多 */}
      <nav aria-label={zh ? "后台快捷导航" : "Navegação rápida do painel"}
        className="print:hidden lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/97 backdrop-blur border-t border-neutral-200"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0,1fr))` }}>
          {tabs.map(t => {
            const active = isActive(t.href);
            return <Link key={t.href} href={t.href} prefetch aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] px-1 py-2 text-[11px] font-bold ${active ? "text-black" : "text-neutral-400"}`}>
              {active && <span className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[#111]" />}
              <Icon name={t.icon} size={22} />
              <span className="leading-none whitespace-nowrap">{t.label}</span>
            </Link>;
          })}
          <button type="button" onClick={() => setDrawer(true)} aria-label={T.more} aria-expanded={drawer}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] px-1 py-2 text-[11px] font-bold ${drawer ? "text-black" : "text-neutral-400"}`}>
            {drawer && <span className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[#111]" />}
            <Icon name="dots" size={22} />
            <span className="leading-none whitespace-nowrap">{T.more}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

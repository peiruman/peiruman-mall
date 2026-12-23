"use client";
// 商家/代理后台外壳：商家版保持原顶栏+侧栏；代理版手机端独立精简顶栏+抽屉+底部五栏，桌面 lg 保留左侧菜单+原顶栏。
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import BackendTopTools from "./BackendTopTools";

const ICONS: Record<string, JSX.Element> = {
  home: <><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V21h13V9.5" /><path d="M9.5 21v-6h5v6" /></>,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  box: <><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" /></>,
  store: <><path d="M4 9.5L5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12.5V20h13v-7.5M9.5 20v-5h5v5" /></>,
  receipt: <><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3z" /><path d="M9 8h6M9 12h6" /></>,
  user: <><circle cx="12" cy="8" r="3.6" /><path d="M5 20.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" /></>,
  bell: <><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15L6 16z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  help: <><path d="M4 12a8 8 0 0 1 16 0" /><rect x="2.8" y="12" width="4" height="6.5" rx="2" /><rect x="17.2" y="12" width="4" height="6.5" rx="2" /><path d="M19.5 18.5c0 1.7-1.6 2.5-4 2.5h-2" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  logout: <><path d="M14 4h5v16h-5" /><path d="M10.5 8L6 12l4.5 4M6 12h11" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5s1.2-6.2 3.6-8.5z" /></>,
};
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">{ICONS[name]}</svg>;
}

export default function AdminShell({ title, subtitle, nav, more, groups, alert, adminPreview, children }: any) {
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [unread, setUnread] = useState(0);
  useEffect(() => { setPendingHref(null); setDrawer(false); }, [pathname]);
  const [lang, setLang] = useState<string | null>(null);
  useEffect(() => { const c = document.cookie.match(/(?:^|; )pm_lang=(zh|pt)/)?.[1]; const s = (() => { try { return localStorage.getItem("pm_lang"); } catch { return null; } })();
    if (!c && (s === "zh" || s === "pt")) { document.cookie = `pm_lang=${s};path=/;max-age=${86400 * 365}`; location.reload(); return; }
    setLang(c || "pt"); }, []);
  const switchLang = (l: string) => { document.cookie = `pm_lang=${l};path=/;max-age=${86400 * 365}`; try { localStorage.setItem("pm_lang", l); } catch {} location.reload(); };
  const zhUI = lang ? lang === "zh" : !title.includes("revendedor");
  const isAgent = title.includes("代理") || title.includes("revendedor");
  const base = isAgent ? "/agent" : "/admin";
  useEffect(() => {
    if (!isAgent) return;
    const load = () => fetch("/api/backend/notifications").then(r => r.json()).then(d => setUnread(d.unread || 0)).catch(() => {});
    load(); const iv = setInterval(load, 45000); const onRead = (e: any) => { if (typeof e.detail?.unread === "number") setUnread(e.detail.unread); else load(); }; window.addEventListener("pm-notifications-read", onRead); return () => { clearInterval(iv); window.removeEventListener("pm-notifications-read", onRead); };
  }, [isAgent]);
  useEffect(() => {
    if (!drawer) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", h);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", h); };
  }, [drawer]);
  const isActive = (href: string) => href === "/admin" || href === "/agent" ? pathname === href : pathname.startsWith(href);
  const link = ([href, label]: string[]) => {
    const active = isActive(href);
    const pending = pendingHref === href && !active;
    return <Link key={href} href={href} prefetch onClick={() => { if (!active) setPendingHref(href); }}
      aria-current={active ? "page" : undefined}
      className={`whitespace-nowrap px-5 py-2.5 rounded-full text-[13px] font-bold uppercase tracking-[0.08em] transition ${active || pending
        ? "bg-brand text-white" : "text-neutral-500 hover:bg-neutral-100 hover:text-black"}`}>{label}{pending ? " …" : ""}</Link>;
  };
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      if (!r.ok) throw new Error("logout failed");
      location.href = isAgent ? "/conta?tab=login" : "/conta";
    } catch {
      setLoggingOut(false);
      alert(zhUI ? "退出失败，请检查网络后重试。" : "Falha ao sair. Verifique a conexão e tente novamente.");
    }
  };
  const langSwitch = (
    <div className="flex items-center rounded-full border border-neutral-300 overflow-hidden shrink-0" role="group" aria-label="语言 / Idioma">
      <button type="button" onClick={() => switchLang("pt")} className={`min-h-[36px] px-3 text-xs font-extrabold ${lang === "pt" ? "bg-black text-white" : "text-neutral-500 hover:text-black"}`}>PT</button>
      <button type="button" onClick={() => switchLang("zh")} className={`min-h-[36px] px-3 text-xs font-extrabold whitespace-nowrap ${lang === "zh" ? "bg-black text-white" : "text-neutral-500 hover:text-black"}`}>中文</button>
    </div>
  );
  const allNav: string[][] = [...(groups?.length > 0 ? groups.flatMap((g: any) => g.items) : nav || []), ...(more || [])];
  const tabs: [string, string, string][] = [
    ["/agent", zhUI ? "工作台" : "Painel", "grid"],
    ["/agent/produtos", zhUI ? "选品" : "Produtos", "box"],
    ["/agent/loja", zhUI ? "店铺" : "Loja", "store"],
    ["/agent/pedidos", zhUI ? "订单" : "Pedidos", "receipt"],
    ["/agent/conta", zhUI ? "我的" : "Conta", "user"],
  ];

  return (
    <div className="pm-admin bg-neutral-50 min-h-screen">
      {/* 代理版手机顶栏（lg 以下） */}
      {isAgent && (
        <header className="print:hidden lg:hidden sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-neutral-200">
          <div className="h-[56px] px-4 flex items-center gap-2">
            <a href="/" className="min-w-0 flex-1" aria-label={zhUI ? "回商城首页" : "Voltar à loja"}>
              <span className="block text-[17px] font-black tracking-[0.14em] leading-none text-black">PEIRUMAN</span>
              <span className="mt-1 block text-[9px] font-bold tracking-[0.22em] text-[#a8894f] leading-none truncate">PARTNER CENTER · {zhUI ? "代理中心" : "ÁREA DO REVENDEDOR"}</span>
            </a>
            <Link href="/agent/notificacoes" aria-label={zhUI ? "通知" : "Notificações"}
              className="relative w-10 h-10 shrink-0 grid place-items-center rounded-full text-neutral-700 hover:bg-neutral-100">
              <Icon name="bell" size={21} />
              {unread > 0 && <span className="absolute top-0.5 right-0 min-w-[17px] h-[17px] px-1 grid place-items-center rounded-full bg-black text-white text-[10px] font-bold leading-none">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <Link href="/agent/ajuda" aria-label={zhUI ? "客服帮助" : "Ajuda"}
              className="w-10 h-10 shrink-0 grid place-items-center rounded-full text-neutral-700 hover:bg-neutral-100">
              <Icon name="help" size={21} />
            </Link>
            <button type="button" onClick={() => setDrawer(true)} aria-label={zhUI ? "打开菜单" : "Abrir menu"} aria-expanded={drawer}
              className="w-10 h-10 shrink-0 grid place-items-center rounded-full text-neutral-700 hover:bg-neutral-100">
              <Icon name="menu" size={21} />
            </button>
          </div>
        </header>
      )}

      {/* 原顶栏：商家版全尺寸；代理版仅桌面 lg */}
      <header className={`print:hidden sticky top-0 z-50 bg-white border-b border-neutral-200 ${isAgent ? "hidden lg:block" : ""}`}>
        <div className="min-h-[60px] lg:min-h-[72px] px-4 sm:px-6 lg:px-8 py-2.5 lg:py-3 flex flex-wrap items-center gap-x-2.5 lg:gap-x-4 gap-y-2.5">
          <a href="/" className="flex items-center gap-3 shrink-0 min-w-0" aria-label={zhUI ? "回商城首页" : "Voltar à loja"} title={zhUI ? "回商城首页" : "Voltar à loja"}>
            <img src="/logo.png" alt="PEIRUMAN" className="h-9 w-auto" />
            <span className="hidden sm:block h-9 w-px bg-neutral-200" />
            <span className="min-w-0">
              <span className="block font-extrabold text-base sm:text-lg uppercase tracking-wide leading-tight truncate max-w-[38vw] sm:max-w-none">{title}</span>
              <span className="hidden md:block max-w-[260px] truncate text-xs text-neutral-500 mt-0.5">{subtitle}</span>
            </span>
          </a>
          <a href="/" className="shrink-0 inline-flex items-center gap-1.5 min-h-[40px] rounded-full bg-black text-white px-3.5 sm:px-4 text-xs font-black whitespace-nowrap">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3.5 11L12 3.5 20.5 11"/><path d="M5.5 9.5V21h13V9.5"/></svg>
            {zhUI ? "回首页" : "Loja"}</a>

          {(!isAgent || adminPreview) && (
            <nav aria-label="后台切换" className="flex items-center rounded-full border border-neutral-300 bg-neutral-100 p-1 shrink-0">
              <a href="/admin" className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-extrabold transition ${!isAgent ? "bg-black text-white" : "text-neutral-500 hover:text-black"}`}>{zhUI ? "商家后台" : "Admin"}</a>
              <a href="/agent" title={zhUI ? "管理员只读预览；真实代理用代理账号登录" : "Prévia somente leitura do administrador"}
                className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-extrabold transition ${isAgent ? "bg-black text-white" : "text-neutral-500 hover:text-black"}`}>{zhUI ? "代理后台" : "Revendedor"}{adminPreview ? (zhUI ? "预览" : " (prévia)") : ""}</a>
            </nav>
          )}

          {langSwitch}
          <BackendTopTools base={base} />

          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={logout} disabled={loggingOut}
              className="text-[11px] font-bold uppercase tracking-[0.15em] border border-red-200 text-red-600 rounded-full px-4 sm:px-5 py-2 bg-white hover:bg-red-600 hover:text-white transition disabled:opacity-50">
              {loggingOut ? (zhUI ? "退出中…" : "Saindo…") : (zhUI ? "退出" : "Sair")}
            </button>
          </div>
        </div>
      </header>

      {/* 代理版手机抽屉 */}
      {isAgent && drawer && (
        <div className="lg:hidden fixed inset-0 z-[70] print:hidden" role="dialog" aria-modal="true" aria-label={zhUI ? "代理菜单" : "Menu do revendedor"}>
          <button type="button" aria-label={zhUI ? "关闭菜单" : "Fechar menu"} onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/45" />
          <div className="absolute right-0 top-0 h-full w-[84vw] max-w-[320px] bg-white shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 pt-5 pb-4 border-b border-neutral-100 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-black tracking-[0.14em]">PEIRUMAN</div>
                <div className="mt-1 text-[9px] font-bold tracking-[0.22em] text-[#a8894f]">PARTNER CENTER · {zhUI ? "代理中心" : "REVENDEDOR"}</div>
                {subtitle && <div className="mt-2 text-xs text-neutral-500 break-words">{subtitle}</div>}
              </div>
              <button type="button" onClick={() => setDrawer(false)} aria-label={zhUI ? "关闭菜单" : "Fechar menu"}
                className="w-9 h-9 shrink-0 grid place-items-center rounded-full text-neutral-600 hover:bg-neutral-100"><Icon name="close" size={19} /></button>
            </div>
            <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-3" aria-label={zhUI ? "全部功能" : "Todas as funções"}>
              {allNav.map(([href, label]) => {
                const active = isActive(href);
                return <Link key={href} href={href} prefetch onClick={() => setDrawer(false)} aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-3 text-sm font-bold ${active ? "bg-black text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>
                  <span className="min-w-0 break-words">{label}</span>
                  {href === "/agent/notificacoes" && unread > 0 && <span className={`shrink-0 min-w-[20px] h-5 px-1.5 grid place-items-center rounded-full text-[11px] font-black ${active ? "bg-[#c9a86a] text-black" : "bg-black text-white"}`}>{unread > 99 ? "99+" : unread}</span>}
                </Link>;
              })}
            </nav>
            <div className="border-t border-neutral-100 px-5 py-4 space-y-3" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-neutral-700"><Icon name="globe" size={18} />{zhUI ? "语言" : "Idioma"}</span>
                {langSwitch}
              </div>
              {adminPreview && <a href="/admin" className="flex items-center gap-2.5 rounded-xl border border-neutral-200 px-3.5 py-3 text-sm font-bold text-black">
                <Icon name="grid" size={18} />{zhUI ? "返回商家后台（管理员预览）" : "Voltar ao admin (prévia)"}</a>}
              <a href="/" className="flex items-center gap-2.5 rounded-xl bg-black px-3.5 py-3 text-sm font-bold text-white">
                <Icon name="home" size={18} />{zhUI ? "回商城首页" : "Voltar à loja"}</a>
              <button type="button" onClick={logout} disabled={loggingOut}
                className="w-full flex items-center gap-2.5 rounded-xl border border-red-200 px-3.5 py-3 text-sm font-bold text-red-600 disabled:opacity-50">
                <Icon name="logout" size={18} />{loggingOut ? (zhUI ? "退出中…" : "Saindo…") : (zhUI ? "退出登录" : "Sair")}</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row w-full">
        <aside className={`${isAgent ? "hidden lg:block " : ""}lg:w-72 shrink-0 bg-white border-r border-neutral-200 text-black lg:h-[calc(100dvh-72px)] lg:max-h-[calc(100dvh-72px)] lg:overflow-y-auto lg:overscroll-contain lg:sticky lg:top-[72px] self-start w-full`}>
          <div className="px-7 pt-6 pb-4 lg:hidden">
            <div className="text-xs text-neutral-500 break-all">{subtitle}</div>
          </div>
          {alert}
          <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible px-4 pt-4 lg:pt-6 pb-6">
            {groups?.length > 0 ? groups.map((g: any) => (
              <div key={g.title} className="flex lg:flex-col gap-1 shrink-0">
                <div className="hidden lg:block px-5 pt-4 pb-1 text-[11px] font-black tracking-[0.18em] text-neutral-400">{g.title}</div>
                {g.items.map(link)}
              </div>)) : nav.map(link)}
            {more?.length > 0 && <details className="shrink-0">
              <summary className="whitespace-nowrap px-5 py-2.5 rounded-full text-[13px] font-bold uppercase tracking-[0.08em] text-neutral-500 hover:bg-neutral-100 hover:text-black cursor-pointer list-none">
                {zhUI ? "更多功能 ▾" : "Mais ▾"}</summary>
              <div className="flex lg:flex-col gap-1 mt-1 lg:pl-3">{more.map(link)}</div>
            </details>}
          </nav>
          <div className="hidden lg:block px-7 pb-8 text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-400">PEIRUMAN · Brasil · Pix / Cartão / Boleto</div>
        </aside>
        <main className={`flex-1 min-w-0 px-4 sm:px-10 py-5 lg:py-10 w-full ${isAgent ? "pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-10" : ""}`}>
          {/* 代理版手机：实名/预览提示保留在内容上方（桌面仍在侧栏） */}
          {isAgent && alert && <div className="lg:hidden -mx-1 mb-4">{alert}</div>}
          {children}
        </main>
      </div>

      {/* 代理版手机底部五栏 */}
      {isAgent && (
        <nav aria-label={zhUI ? "代理快捷导航" : "Navegação do revendedor"}
          className="print:hidden lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/97 backdrop-blur border-t border-neutral-200"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <div className="grid grid-cols-5">
            {tabs.map(([href, label, icon]) => {
              const active = isActive(href);
              return <Link key={href} href={href} prefetch aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] px-1 py-2 text-[11px] font-bold ${active ? "text-black" : "text-neutral-400"}`}>
                {active && <span className="absolute top-0 h-[2.5px] w-8 rounded-full bg-[#c9a86a]" />}
                <Icon name={icon} size={22} />
                <span className="leading-none whitespace-nowrap">{label}</span>
              </Link>;
            })}
          </div>
        </nav>
      )}
    </div>
  );
}

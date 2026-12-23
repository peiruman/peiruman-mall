"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getCart } from "./cart";
import { brl, pixPrice } from "@/lib/utils";
import { usePixDiscountPercent } from "./PixDiscountProvider";
import CategoryIcon from "./CategoryIcon";

// 搜索框 + 联想下拉（产品/类目/热搜词）
function SearchBox({ zh, className = "" }: { zh: boolean; className?: string }) {
  const pixDiscountPercent = usePixDiscountPercent();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<any>(null);
  const timer = useRef<any>(null);
  const boxRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);
  const fetchSuggest = (value: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search/suggest?q=${encodeURIComponent(value)}`);
        setData(await r.json()); setOpen(true);
      } catch {}
    }, value ? 220 : 0);
  };
  return (
    <form ref={boxRef} className={`relative ${className}`} onSubmit={e => { e.preventDefault(); location.href = `/produtos?q=${encodeURIComponent(q)}`; }}>
      <input value={q} onChange={e => { setQ(e.target.value); fetchSuggest(e.target.value.trim()); }}
        onFocus={() => fetchSuggest(q.trim())} onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder={zh ? "搜索产品、品牌、类目..." : "Buscar produtos, marcas, categorias..."}
        className="w-full border border-neutral-200 bg-neutral-100 rounded-full px-5 py-3 pr-12 text-base outline-none focus:border-black focus:bg-white uppercase placeholder:normal-case" />
      <button type="submit" aria-label={zh ? "搜索" : "Buscar"} className="absolute right-1 top-1/2 -translate-y-1/2 bg-black text-white w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg></button>
      {open && data && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-neutral-200 rounded-lg shadow-xl z-50 overflow-hidden text-left max-h-[70dvh] overflow-y-auto">
          {!q && data.hot?.length > 0 && <div className="p-3">
            <div className="text-xs font-bold text-gray-400 mb-2">{zh ? "热门搜索" : "Buscas populares"}</div>
            <div className="flex flex-wrap gap-1.5">{data.hot.map((h: any) => (
              <Link key={h.slug} href={`/produto/${h.slug}`} className="text-xs bg-neutral-100 rounded-full px-3 py-1 uppercase tracking-wide hover:bg-neutral-200">{zh ? h.nameZh : h.namePt}</Link>))}</div>
          </div>}
          {data.categories?.map((c: any) => (
            <Link key={c.slug} href={`/produtos?categoria=${c.slug}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-neutral-100 text-sm uppercase tracking-wide">
              <span className="font-semibold">{zh ? c.nameZh : c.namePt}</span>
              <span className="text-xs text-gray-400">{zh ? "类目" : "categoria"}</span></Link>))}
          {data.products?.map((p: any) => (
            <Link key={p.slug} href={`/produto/${p.slug}`} className="flex items-center gap-3 px-4 py-2 hover:bg-neutral-100">
              <img src={p.imageUrl} alt="" loading="eager" decoding="async" referrerPolicy="no-referrer" onError={e => { const el = e.currentTarget; if (!el.src.endsWith("/images/placeholder.svg")) el.src = "/images/placeholder.svg"; }} className="w-10 h-12 object-cover bg-neutral-100 shrink-0" />
              <span className="flex-1 min-w-0"><span className="block text-sm line-clamp-2">{zh ? p.nameZh : p.namePt}</span>
                <span className="text-xs font-bold text-black">{brl(pixPrice(p.price, pixDiscountPercent))}{pixDiscountPercent > 0 && <> <span className="font-normal text-neutral-500 uppercase">Pix</span></>}</span></span>
            </Link>))}
          {q && !data.products?.length && !data.categories?.length &&
            <div className="px-4 py-3 text-sm text-gray-400">{zh ? "没有联想结果，按回车搜索" : "Sem sugestões — pressione Enter para buscar"}</div>}
        </div>)}
    </form>
  );
}

export default function Header({ lang, announcement, categories = [], logoUrl }: { lang: string; announcement?: string; categories?: any[]; logoUrl?: string }) {
  const [count, setCount] = useState(0);
  const [unread, setUnread] = useState(0);
  useEffect(() => { const f = () => fetch("/api/account/notifications").then(r => r.json()).then(d => d.ok && setUnread(d.unread)).catch(() => {});
    f(); const t = setInterval(f, 30000); return () => clearInterval(t); }, []);
  const [menu, setMenu] = useState(false);
  const [loc, setLoc] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname() || "/";
  const router = useRouter();
  useEffect(() => { setLoc(location.pathname + location.search); setMenu(false); setMega(null); }, [pathname]);
  useEffect(() => { // 吸顶收缩：下滑隐藏手机搜索/代理条/图标分类（滞回防抖动），公告条随页面滚走
    const onScroll = () => setScrolled(window.scrollY > 8); // BUG-011: 只加阴影，绝不收缩在流高度（收缩致页面高度突变、iOS滚动回弹）
    onScroll(); window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [mega, setMega] = useState<string | null>(null); // 桌面悬停展开的大类 slug
  const [expanded, setExpanded] = useState<string | null>(null); // 移动端抽屉展开的大类 slug
  const megaTimer = useRef<any>(null);
  const openMega = (slug: string | null) => { clearTimeout(megaTimer.current); megaTimer.current = setTimeout(() => setMega(slug), slug ? 60 : 160); };
  useEffect(() => {
    const update = () => setCount(getCart().reduce((s, i) => s + i.qty, 0));
    update(); setLoc(location.pathname + location.search);
    window.addEventListener("pm-cart", update);
    return () => window.removeEventListener("pm-cart", update);
  }, []);
  useEffect(() => { // 底部导航「分类」按钮通过事件打开汉堡抽屉
    const open = () => setMenu(true);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setMega(null); } };
    window.addEventListener("pm-open-menu", open);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pm-open-menu", open); window.removeEventListener("keydown", esc); };
  }, []);
  useEffect(() => {
    if (!menu) { // 关闭/导航后强制释放滚动锁，绝不残留 overflow:hidden（曾导致手机整页不能上滑）
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; document.documentElement.style.overflow = ""; };
  }, [menu, pathname]);
  const switchLang = (l: string) => { document.cookie = `pm_lang=${l};path=/;max-age=${86400 * 365}`; try { localStorage.setItem("pm_lang", l); } catch {} location.reload(); };
  const zh = lang === "zh";
  const isConta = pathname === "/conta" || pathname.startsWith("/conta/"); // 个人中心手机端用独立简洁顶栏，不显示搜索/分类/促销/代理横幅
  // 两级类目：前台只显示启用（active）类目，按后台 sort 排序；停用一级的二级类目随之不显示
  const visibleCats = categories.filter((c: any) => c.active !== false)
    .slice().sort((a: any, b: any) => (a.sort ?? 0) - (b.sort ?? 0));
  const parents = visibleCats.filter((c: any) => !c.parentId);
  const childrenOf = (p: any) => visibleCats.filter((c: any) => c.parentId === p.id);
  const megaCat = parents.find((c: any) => c.slug === mega);
  // 桌面一级精简导航 + 手机图标入口：短名映射现有真实一级 slug（seed：moda-feminina/tecnologia/outdoor/casa）；
  // 类目被停用/删除时该项自动隐藏，不产生死链；其余一级（beleza/mae-bebe 等）只进「全部分类」下拉与抽屉
  const CORE: { slug: string; pt: string; zh: string; hideCls?: string }[] = [
    { slug: "vestuario-calcados", pt: "Moda", zh: "服饰" },
    { slug: "tecnologia", pt: "Tech", zh: "数码" },
    { slug: "outdoor", pt: "Outdoor", zh: "户外" },
    { slug: "casa", pt: "Casa", zh: "家居", hideCls: "hidden lg:block" },
  ];
  // 服饰鞋帽新一级分类：优先新 slug，其次后台改名类目，旧 moda-feminina 仅作数据兜底（链接始终新 slug）
  const resolveCat = (slug: string) => parents.find((p: any) => p.slug === slug)
    || (slug === "vestuario-calcados" ? parents.find((p: any) => p.nameZh?.includes("服饰鞋帽")) || parents.find((p: any) => p.slug === "moda-feminina") : undefined);
  const coreItems = CORE.map(c => ({ ...c, cat: resolveCat(c.slug) })).filter(c => c.cat);
  // 手机双排图标分类：后台一级类目按 sort，空分类（无在售商品且无子类）自动隐藏，服饰鞋帽必显
  const linkSlugOf = (c: any) => (c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽")) ? "vestuario-calcados" : c.slug;
  const mobileCats = parents
    .filter((c: any) => (c.productCount ?? 1) > 0 || childrenOf(c).length > 0 || c.slug === "vestuario-calcados" || c.slug === "moda-feminina" || c.nameZh?.includes("服饰鞋帽"))
    .slice(0, 9)
    .map((c: any) => ({ ...c, linkSlug: linkSlugOf(c) }));
  const coreIcon = (slug: string) => {
    const common = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    switch (slug) {
      case "vestuario-calcados": return <svg {...common}><path d="M8 3L3 7l2 3 2-1v12h10V9l2 1 2-3-5-4a4 4 0 0 1-8 0z"/></svg>;
      case "tecnologia": return <svg {...common}><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>;
      case "outdoor": return <svg {...common}><path d="M12 4L2.5 20h19L12 4z"/><path d="M12 12l-3.5 8h7L12 12z"/></svg>;
      case "casa": return <svg {...common}><path d="M3.5 11L12 3.5 20.5 11"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>;
      default: return <svg {...common}><path d="M3.5 3.5H12l8.5 8.5-8.5 8.5L3.5 12z"/><circle cx="8" cy="8" r="1.6"/></svg>; // Ofertas 标签
    }
  };
  const sideLinks: [string, string][] = [
    ["/parceiros", zh ? "代理中心" : "Parceiros"],
    ["/pedido", zh ? "查订单" : "Rastrear pedido"],
    ["/atendimento", zh ? "帮助" : "Ajuda"],
  ];
  const [locPath, locQuery = ""] = loc.split("?");
  const params = new URLSearchParams(locQuery);
  const activeCatSlug = params.get("categoria") || "";
  const activeParent = parents.find((c: any) => linkSlugOf(c) === activeCatSlug || c.slug === activeCatSlug || childrenOf(c).some((k: any) => k.slug === activeCatSlug));
  const isActive = (href: string) => {
    if (href === "/") return locPath === "/";
    if (href === "/parceiros") return locPath.startsWith("/parceiros") || locPath.startsWith("/revenda");
    const [hp, hq = ""] = href.split("?"); const hpms = new URLSearchParams(hq);
    if (locPath !== hp) return false;
    if (hpms.get("categoria")) return !!activeParent && linkSlugOf(activeParent) === hpms.get("categoria");
    if (hpms.get("oferta")) return params.get("oferta") === "1";
    if (hpms.get("ordem")) return params.get("ordem") === hpms.get("ordem");
    return loc === href;
  };
  const langSwitch = (
    <div className="flex shrink-0 border border-neutral-300 rounded-full overflow-hidden text-xs font-bold">
      <button onClick={() => switchLang("pt")} className={`min-h-[44px] px-2 sm:px-2.5 py-1.5 ${!zh ? "bg-black text-white" : ""}`}>PT</button>
      <button onClick={() => switchLang("zh")} className={`min-h-[44px] px-2 sm:px-2.5 py-1.5 whitespace-nowrap ${zh ? "bg-black text-white" : ""}`}>中文</button>
    </div>);
  const linkCls = (href: string, red = false) =>
    `inline-flex min-h-[40px] items-center px-1.5 xl:px-2.5 py-1.5 rounded-full whitespace-nowrap shrink-0 ${red && !isActive(href) ? "text-red-600" : "text-neutral-700"} ${isActive(href) ? "bg-black text-white" : red ? "hover:bg-red-50" : "hover:bg-neutral-100 hover:text-black"}`;
  return (
    <header className="contents">
      {/* 第一层：公告条 */}
      {announcement && <div className={`print:hidden bg-black text-white overflow-hidden py-2 px-4 text-center ${isConta ? "hidden md:block" : ""}`} aria-label={announcement}>
        <div className="line-clamp-2 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.08em] sm:tracking-[0.18em]">{announcement}</div></div>}
      {/* 吸顶区：主栏+导航吸顶（公告条滚走），滚动后加阴影；手机下滑收缩搜索/代理条/图标分类 */}
      <div className={`print:hidden ${isConta ? "hidden md:block" : ""} sticky top-0 z-40 bg-white border-b border-neutral-200 ${scrolled ? "shadow-[0_2px_16px_rgba(0,0,0,0.10)]" : ""}`}>
      {/* 第二层：Logo + 搜索 + 账户/收藏/购物车/语言 */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex items-center gap-1.5 sm:gap-4 min-w-0">
        {pathname !== "/" && <button className="md:hidden min-w-[40px] min-h-[44px] inline-flex items-center justify-center p-1" aria-label={zh ? "返回上一级" : "Voltar"}
          onClick={() => { if (window.history.length > 1) router.back(); else router.push("/"); }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
        </button>}
        <button className="md:hidden min-w-[40px] min-h-[44px] inline-flex items-center justify-center p-1" aria-label={zh ? "菜单" : "Menu"} onClick={() => setMenu(true)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
        </button>
        <Link href="/" aria-label="PEIRUMAN" className="flex-1 sm:flex-none min-w-0 overflow-hidden"><img src={logoUrl || "/logo.png"} alt="PEIRUMAN" className="h-8 sm:h-11 w-full max-w-[118px] sm:w-auto sm:max-w-none object-contain object-left" /></Link>
        <SearchBox zh={zh} className="flex-1 hidden sm:block" />
        <nav className="ml-auto flex items-center gap-1.5 sm:gap-5 text-sm font-bold uppercase tracking-[0.12em] shrink-0">
          <span className="hidden sm:block">{langSwitch}</span>
          <Link href="/conta?tab=notificacoes" className="relative inline-flex min-w-[44px] min-h-[44px] items-center justify-center gap-1.5" aria-label={zh ? "我的账户" : "Minha conta"}>
            {unread > 0 && <span className="absolute -top-2 -left-2 bg-red-500 text-white text-[10px] font-black rounded-full min-w-[16px] h-4 px-0.5 flex items-center justify-center">{unread > 99 ? "99+" : unread}</span>}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/></svg>
            <span className="hidden lg:inline">{zh ? "账户" : "Conta"}</span></Link>
          <Link href="/conta?tab=pedidos" className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5" aria-label={zh ? "我的订单" : "Meus pedidos"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/></svg>
            <span className="hidden lg:inline">{zh ? "订单" : "Pedidos"}</span></Link>
          <Link href="/conta?tab=favoritos" className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5" aria-label={zh ? "收藏" : "Favoritos"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 20.5C7 16.5 3 13.3 3 9.3 3 6.4 5.2 4.5 7.7 4.5c1.7 0 3.4.9 4.3 2.4.9-1.5 2.6-2.4 4.3-2.4C18.8 4.5 21 6.4 21 9.3c0 4-4 7.2-9 11.2z"/></svg>
            <span className="hidden lg:inline">{zh ? "收藏" : "Favoritos"}</span></Link>
          <Link href="/carrinho" className="relative inline-flex min-w-[44px] min-h-[44px] items-center justify-center gap-1.5" aria-label={zh ? "购物车" : "Carrinho"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 8h14l-1.2 12H6.2L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>
            <span className="hidden lg:inline">{zh ? "购物车" : "Carrinho"}</span>
            {count > 0 && <span className="absolute -top-2 -left-2 bg-black text-white text-[10px] rounded-full w-4 h-4 flex items-center justify-center">{count}</span>}
          </Link>
        </nav>
      </div>
      {/* 第三层：桌面单行导航（全部分类下拉 + 精简一级 + 右侧黑胶囊），nowrap 不溢出 */}
      <nav className="relative hidden md:block border-t border-neutral-100" aria-label={zh ? "分类导航" : "Categorias"} onMouseLeave={() => openMega(null)}>
        <div className="max-w-7xl mx-auto px-4 lg:px-6 flex flex-nowrap items-center gap-0.5 py-0.5 text-[12px] font-extrabold uppercase tracking-normal">
          <Link href="/" onMouseEnter={() => openMega(null)} aria-current={isActive("/") ? "page" : undefined} className={linkCls("/")}>{zh ? "首页" : "Início"}</Link>
          <button type="button" aria-expanded={mega === "__all__"} aria-haspopup="true"
            onMouseEnter={() => openMega("__all__")}
            onClick={() => setMega(mega === "__all__" ? null : "__all__")}
            className={`inline-flex min-h-[40px] items-center gap-1.5 px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 ${mega === "__all__" || activeCatSlug ? "bg-black text-white" : "bg-neutral-100 text-black hover:bg-neutral-200"}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
            {zh ? "全部分类" : "Todas as categorias"}
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className={`transition-transform ${mega === "__all__" ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <Link href="/produtos?ordem=novidades" onMouseEnter={() => openMega(null)} className={linkCls("/produtos?ordem=novidades")}>{zh ? "新品" : "Novidades"}</Link>
          <span className="hidden lg:block shrink-0">
            <Link href="/produtos?ordem=vendidos" onMouseEnter={() => openMega(null)} className={linkCls("/produtos?ordem=vendidos")}>{zh ? "热卖" : "Mais vendidos"}</Link>
          </span>
          {coreItems.map(c => {
            const href = `/produtos?categoria=${c.slug}`;
            const kids = childrenOf(c.cat);
            return (
              <span key={c.slug} className={`shrink-0 ${c.hideCls || ""}`} onMouseEnter={() => openMega(kids.length ? c.slug : null)}>
                <Link href={href} onClick={() => setMega(null)}
                  className={`${linkCls(href)} inline-flex items-center gap-1 ${mega === c.slug ? "bg-black text-white" : ""}`}>
                  {zh ? c.zh : c.pt}
                  {kids.length > 0 && <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className={`transition-transform ${mega === c.slug ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6"/></svg>}
                </Link>
              </span>);
          })}
          <Link href="/produtos?oferta=1" onMouseEnter={() => openMega(null)} className={linkCls("/produtos?oferta=1", true)}>{zh ? "优惠" : "Ofertas"}</Link>
          <div className="ml-auto pl-3 shrink-0">
            <Link href="/parceiros" onMouseEnter={() => openMega(null)}
              className={`inline-flex min-h-[36px] items-center bg-black text-white text-[11px] font-black uppercase tracking-[0.06em] px-4 py-2 rounded-full shadow-sm hover:bg-neutral-800 transition whitespace-nowrap ${isActive("/parceiros") ? "ring-2 ring-red-500 ring-offset-2" : ""}`}>
              {zh ? "成为代理" : "Seja um Parceiro"}</Link>
          </div>
        </div>
        {/* 全部分类下拉：一级分列 + 二级子类目，链接真实类目 slug */}
        {mega === "__all__" && parents.length > 0 && (
          <div className="absolute left-0 right-0 top-full bg-white border-t border-neutral-100 border-b border-neutral-200 shadow-xl z-40"
            onMouseEnter={() => openMega("__all__")}>
            <div className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-6">
              {parents.map((p: any) => (
                <div key={p.id} className="min-w-0">
                  <Link href={`/produtos?categoria=${linkSlugOf(p)}`} onClick={() => setMega(null)}
                    className="block text-[13px] font-black uppercase tracking-[0.08em] pb-2 mb-1.5 border-b-2 border-black hover:text-neutral-500">
                    {zh ? p.nameZh : p.namePt}</Link>
                  {childrenOf(p).map((k: any) => (
                    <Link key={k.id} href={`/produtos?categoria=${k.slug}`} onClick={() => setMega(null)}
                      className="block py-1 text-sm text-neutral-600 hover:text-black hover:font-bold">
                      {zh ? k.nameZh : k.namePt}</Link>))}
                </div>))}
            </div>
          </div>)}
        {/* 核心一级悬停 mega 面板：子类目网格 */}
        {megaCat && childrenOf(megaCat).length > 0 && (
          <div className="absolute left-0 right-0 top-full bg-white border-t border-neutral-100 border-b border-neutral-200 shadow-xl z-40"
            onMouseEnter={() => openMega(megaCat.slug)}>
            <div className="max-w-7xl mx-auto px-6 py-6">
              <div className="flex items-baseline gap-4 mb-4">
                <span className="text-base font-black uppercase tracking-[0.12em]">{zh ? megaCat.nameZh : megaCat.namePt}</span>
                <Link href={`/produtos?categoria=${linkSlugOf(megaCat)}`} onClick={() => setMega(null)}
                  className="text-xs font-bold uppercase tracking-[0.12em] underline underline-offset-4 hover:text-neutral-500">
                  {zh ? "查看全部 →" : "Ver tudo →"}</Link>
              </div>
              <div className="grid grid-cols-4 lg:grid-cols-6 gap-x-6 gap-y-1">
                {childrenOf(megaCat).map((k: any) => (
                  <Link key={k.id} href={`/produtos?categoria=${k.slug}`} onClick={() => setMega(null)}
                    className="py-2 text-[15px] text-neutral-600 hover:text-black hover:font-bold border-b border-neutral-50">
                    {zh ? k.nameZh : k.namePt}</Link>))}
              </div>
            </div>
          </div>)}
      </nav>
      </div>
      {/* BUG-011: 手机搜索/代理/分类在吸顶区外，随页面自然滚走，不收缩高度 */}
      <div className={`print:hidden bg-white ${isConta ? "hidden" : ""}`}>
      <div className={`sm:hidden px-3 pb-2 flex items-center gap-2 `}><SearchBox zh={zh} className="flex-1 min-w-0" />{langSwitch}</div>
      {/* 手机搜索下方独立代理推广入口 */}
      <div className={`md:hidden px-3 pb-2 `}>
        <Link href="/parceiros" className="flex min-h-[44px] items-center justify-between gap-2 rounded-full bg-black px-4 py-2 text-white">
          <span className="min-w-0 truncate text-[12px] font-black uppercase tracking-[0.08em]">{zh ? "成为代理 · 你来卖，我们发货" : "Seja um Parceiro · Você vende, a gente entrega"}</span>
          <span aria-hidden className="shrink-0 text-base leading-none">→</span>
        </Link>
      </div>
      {/* 手机顶部双排图标分类（后台类目 sort/显隐/图标可配，空分类自动隐藏，5列均分适配320-430px） */}
      <nav className={`md:hidden border-t border-neutral-100 `} aria-label={zh ? "核心分类" : "Categorias principais"}>
        <div className="grid grid-cols-5 px-1 py-1">
          {mobileCats.map((c: any) => (
            <Link key={c.id} href={`/produtos?categoria=${c.linkSlug}`}
              className={`flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-[10px] font-bold uppercase leading-tight tracking-wide ${isActive(`/produtos?categoria=${c.linkSlug}`) ? "text-black" : "text-neutral-600"}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isActive(`/produtos?categoria=${c.linkSlug}`) ? "bg-black text-white" : "bg-neutral-100 text-neutral-800"}`}><CategoryIcon icon={c.icon} slug={c.linkSlug} /></span>
              <span className="w-full truncate text-center">{zh ? c.nameZh : c.namePt}</span></Link>))}
          <Link href="/produtos?oferta=1"
            className="flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-[10px] font-bold uppercase leading-tight tracking-wide text-red-600">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50"><CategoryIcon icon="tag" /></span>
            <span className="w-full truncate text-center">{zh ? "优惠" : "Ofertas"}</span></Link>
        </div>
      </nav>
      </div>
      {/* 移动端汉堡抽屉 */}
      {menu && <div className="fixed inset-0 z-[70] md:hidden overscroll-none">
        <div className="absolute inset-0 bg-black/50 touch-none" onClick={() => setMenu(false)} />
        <div className="absolute left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
          <div className="flex shrink-0 items-center justify-between px-4 py-4 border-b border-neutral-100">
            <img src={logoUrl || "/logo.png"} alt="PEIRUMAN" className="h-8 w-auto" />
            <button aria-label={zh ? "关闭" : "Fechar"} onClick={() => setMenu(false)} className="text-2xl leading-none p-1">×</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]">
          <div className="px-5 pt-4 pb-1 text-xs font-black uppercase tracking-[0.2em] text-neutral-400">{zh ? "全部分类" : "Todas as categorias"}</div>
          <div className="py-2 text-base font-bold uppercase tracking-wide">
            <Link href="/" onClick={() => setMenu(false)} className={`block px-5 py-3 ${isActive("/") ? "bg-neutral-100" : ""}`}>{zh ? "首页" : "Início"}</Link>
            <Link href="/produtos?ordem=novidades" onClick={() => setMenu(false)} className="block px-5 py-3">{zh ? "新品" : "Novidades"}</Link>
            <Link href="/produtos?ordem=vendidos" onClick={() => setMenu(false)} className="block px-5 py-3">{zh ? "热卖" : "Mais vendidos"}</Link>
            {parents.map((c: any) => {
              const kids = childrenOf(c);
              const open = expanded === c.slug;
              return (
                <div key={c.id}>
                  <div className="flex items-center">
                    <Link href={`/produtos?categoria=${linkSlugOf(c)}`} onClick={() => setMenu(false)} className="flex-1 px-5 py-3">{zh ? c.nameZh : c.namePt}</Link>
                    {kids.length > 0 && <button aria-label={zh ? "展开子类目" : "Expandir"} aria-expanded={open}
                      onClick={() => setExpanded(open ? null : c.slug)} className="px-4 py-3 text-neutral-500">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`transition-transform ${open ? "rotate-180" : ""}`}><path d="M6 9l6 6 6-6"/></svg>
                    </button>}
                  </div>
                  {open && <div className="bg-neutral-50 py-1 normal-case font-normal">
                    <Link href={`/produtos?categoria=${linkSlugOf(c)}`} onClick={() => setMenu(false)} className="block px-8 py-2.5 font-bold">{zh ? "全部" : "Ver tudo"}</Link>
                    {kids.map((k: any) => (
                      <Link key={k.id} href={`/produtos?categoria=${k.slug}`} onClick={() => setMenu(false)} className="block px-8 py-2.5 text-neutral-600">{zh ? k.nameZh : k.namePt}</Link>))}
                  </div>}
                </div>);
            })}
            <Link href="/produtos?oferta=1" onClick={() => setMenu(false)} className="block px-5 py-3 text-red-600">{zh ? "优惠" : "Ofertas"}</Link>
          </div>
          <div className="border-t border-neutral-100 py-2 text-sm">
            <Link href="/conta?tab=pedidos" onClick={() => setMenu(false)} className="block px-5 py-3 font-black">{zh ? "我的订单" : "Meus pedidos"}</Link>
            <Link href="/conta" onClick={() => setMenu(false)} className="block px-5 py-3">{zh ? "我的账户" : "Minha conta"}</Link>
            <Link href="/conta?tab=favoritos" onClick={() => setMenu(false)} className="block px-5 py-3">{zh ? "收藏" : "Favoritos"}</Link>
            <Link href="/parceiros" onClick={() => setMenu(false)}
              className="mx-4 my-2 flex items-center justify-center bg-black text-white text-sm font-black uppercase tracking-[0.18em] px-5 py-3.5 rounded-full">
              {zh ? "成为代理" : "Seja um Parceiro"}</Link>
            {sideLinks.slice(1).map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setMenu(false)} className="block px-5 py-3 text-neutral-600">{label}</Link>))}
          </div>
          {/* 底部留白：保证滑到底时最后一项 Ajuda 完整可见，不被底栏/浏览器工具栏/安全区遮挡 */}
          <div aria-hidden className="h-28" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} />
          </div>
        </div>
      </div>}
    </header>
  );
}

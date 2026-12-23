"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getCart } from "./cart";
// 移动端底部固定导航：首页 / 分类（打开 Header 汉堡抽屉）/ 代理 / 购物车（角标）/ 个人中心
// 高度 3.5rem + safe-area，与 globals.css 的 --pm-bottom-nav-h 一致，body 底部留白防遮挡
const iconProps = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const ICONS: Record<string, JSX.Element> = {
  home: <svg {...iconProps}><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V21h13V9.5" /></svg>,
  categories: <svg {...iconProps}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>,
  partner: <svg {...iconProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1.2-3.4 3.8-5 6.5-5s5.3 1.6 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.6M18.5 15.4c1.4.8 2.5 2.3 3 4.6" /></svg>,
  cart: <svg {...iconProps}><path d="M5 8h14l-1.2 12H6.2L5 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>,
  account: <svg {...iconProps}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" /></svg>,
};
export default function MobileNav({ lang }: { lang: string }) {
  const zh = lang === "zh";
  const pathname = usePathname() || "/";
  const [count, setCount] = useState(0);
  const [isAgent, setIsAgent] = useState(false);
  useEffect(() => { // 底栏代理入口按真实身份：已开通代理显示「代理中心」进工作台，普通用户「成为代理」进招募页
    try { setIsAgent(sessionStorage.getItem("pm_is_agent") === "1"); } catch {}
    fetch("/api/auth/me").then(r => r.json()).then(d => {
      const a = d.user?.role === "agent" && d.user?.agent?.status === "approved";
      setIsAgent(!!a); try { sessionStorage.setItem("pm_is_agent", a ? "1" : "0"); } catch {}
    }).catch(() => {});
  }, []);
  useEffect(() => {
    const update = () => setCount(getCart().reduce((s, i) => s + i.qty, 0));
    update(); window.addEventListener("pm-cart", update);
    return () => window.removeEventListener("pm-cart", update);
  }, []);
  if (pathname.startsWith("/admin") || pathname.startsWith("/agent") || pathname.startsWith("/etiquetas")) return null;
  // 代理入口动态：已认证代理 -> /agent 代理中心；其余 -> /parceiros 成为代理
  const items = [
    { key: "home", href: "/", label: zh ? "首页" : "Início", active: pathname === "/" },
    { key: "categories", href: null, label: zh ? "分类" : "Categorias", active: pathname.startsWith("/produtos") },
    { key: "partner", href: isAgent ? "/agent" : "/parceiros", label: isAgent ? (zh ? "代理中心" : "Central") : (zh ? "成为代理" : "Parceiro"), active: pathname.startsWith("/parceiros") || pathname.startsWith("/revenda") || pathname.startsWith("/agent") },
    { key: "cart", href: "/carrinho", label: zh ? "购物车" : "Carrinho", active: pathname.startsWith("/carrinho") },
    { key: "account", href: "/conta", label: zh ? "个人中心" : "Conta", active: pathname.startsWith("/conta") },
  ] as const;
  const cls = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-0.5 h-14 text-[10px] font-bold uppercase tracking-[0.08em] ${active ? "text-black" : "text-neutral-400"}`;
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-neutral-200"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-label={zh ? "底部导航" : "Navegação inferior"}>
      <div className="grid grid-cols-5">
        {items.map(item => {
          const inner = (<>
            {item.key === "partner"
              ? <span className="-mt-3 flex h-10 w-10 items-center justify-center rounded-full bg-black text-white shadow-md ring-4 ring-white">{ICONS[item.key]}</span>
              : ICONS[item.key]}
            <span className={`max-w-full truncate ${item.key === "partner" ? "font-black text-black" : ""}`}>{item.label}</span>
            {item.key === "cart" && count > 0 &&
              <span className="absolute top-1.5 right-[calc(50%-20px)] bg-black text-white text-[10px] rounded-full min-w-4 h-4 px-0.5 flex items-center justify-center">{count}</span>}
          </>);
          return item.href
            ? <Link key={item.key} href={item.href} className={cls(item.active)} aria-current={item.active ? "page" : undefined}>{inner}</Link>
            : <button key={item.key} type="button" className={cls(item.active)}
                onClick={() => window.dispatchEvent(new Event("pm-open-menu"))}>{inner}</button>;
        })}
      </div>
    </nav>
  );
}

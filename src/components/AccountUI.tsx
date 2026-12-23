"use client";
// 个人中心专用：线性 SVG 图标 + 移动端简洁顶栏（返回/标题/通知/设置）
// 个人中心/订单/设置页不再沿用商城首页完整头部（搜索/分类/促销/代理横幅在手机端隐藏，见 Header）
import Link from "next/link";
import { useRouter } from "next/navigation";

const P: Record<string, JSX.Element> = {
  back: <path d="M15 5l-7 7 7 7" />,
  bell: <><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15L6 16z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
  home: <><path d="M3.5 11L12 3.5 20.5 11" /><path d="M5.5 9.5V21h13V9.5" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18M16.5 15h.01" /></>,
  box: <><path d="M4 7l8-4 8 4v10l-8 4-8-4z" /><path d="M4 7l8 4 8-4M12 11v10" /></>,
  truck: <><path d="M2.5 6h12v11h-12zM14.5 10h4l3 3.5V17h-7" /><circle cx="6.5" cy="18.5" r="1.8" /><circle cx="17.5" cy="18.5" r="1.8" /></>,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  refund: <><path d="M4 10a8 8 0 1 1-1 6" /><path d="M3 4v6h6" /></>,
  coupon: <><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5z" /><path d="M13 6v2M13 11v2M13 16v2" /></>,
  heart: <path d="M12 20.5C7 16.5 3 13.3 3 9.3 3 6.4 5.2 4.5 7.7 4.5c1.7 0 3.4.9 4.3 2.4.9-1.5 2.6-2.4 4.3-2.4C18.8 4.5 21 6.4 21 9.3c0 4-4 7.2-9 11.2z" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  pin: <><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.6" /></>,
  headset: <><path d="M4 13a8 8 0 0 1 16 0" /><rect x="3" y="13" width="4" height="6" rx="1.6" /><rect x="17" y="13" width="4" height="6" rx="1.6" /><path d="M19 19a3 3 0 0 1-3 2h-2" /></>,
  invoice: <><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z" /><path d="M9 8h6M9 12h6" /></>,
  shield: <><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.3 3.7 5.2 3.7 8.5s-1.2 6.2-3.7 8.5c-2.5-2.3-3.7-5.2-3.7-8.5S9.5 5.8 12 3.5z" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1.2-3.4 3.8-5 6.5-5s5.3 1.6 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.6M18.5 15.4c1.4.8 2.5 2.3 3 4.6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  trash: <><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></>,
  chevron: <path d="M9 5l7 7-7 7" />,
  link: <><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 1 0-5.7-5.7L12 6.6" /><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 1 0 5.7 5.7L12 17.4" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-8M21 20H3" /></>,
  gift: <><rect x="3.5" y="8" width="17" height="4" /><path d="M5.5 12v8h13v-8M12 8v12M12 8a3 3 0 1 1 3-3c0 2-3 3-3 3zM12 8a3 3 0 1 0-3-3c0 2 3 3 3 3z" /></>,
  download: <><path d="M12 4v11M7 11l5 5 5-5M4 20h16" /></>,
  alert: <><path d="M12 3.5L22 20H2z" /><path d="M12 10v4.5M12 17.5h.01" /></>,
  check: <path d="M4.5 12.5l5 5L19.5 7" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  lock: <><rect x="5" y="11" width="14" height="9.5" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.5A2.6 2.6 0 1 1 12 12.6V14M12 17.2h.01" /></>,
  store: <><path d="M4 10v10h16V10M3 6l1.5-3h15L21 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" /></>,
  image: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M4 17l5-4 3.5 3L16 13l4.5 4" /></>,
};

export function Icon({ name, size = 22, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden>
      {P[name] || P.box}
    </svg>
  );
}

// 移动端个人中心顶栏：返回 + 标题 + 通知（未读角标）+ 设置；桌面端不显示（沿用商城头部+侧栏）
export function AccountTopBar({ zh, title, unread = 0, onBack, onBell, onSettings }: {
  zh: boolean; title: string; unread?: number;
  onBack?: () => void; onBell?: () => void; onSettings?: () => void;
}) {
  const router = useRouter();
  const back = onBack || (() => { if (window.history.length > 1) router.back(); else router.push("/"); });
  const btn = "relative inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full text-neutral-800 active:bg-neutral-100";
  return (
    <div className="md:hidden sticky top-0 z-40 -mx-4 px-2 bg-white/95 backdrop-blur border-b border-neutral-200"
      style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex items-center min-h-[52px]">
        <button type="button" onClick={back} className={btn} aria-label={zh ? "返回" : "Voltar"}><Icon name="back" /></button>
        <h1 className="flex-1 min-w-0 text-center text-[17px] font-black truncate px-1">{title}</h1>
        {onBell
          ? <button type="button" onClick={onBell} className={btn} aria-label={zh ? "通知" : "Notificações"}>
              <Icon name="bell" />
              {unread > 0 && <span className="absolute top-1.5 right-1 bg-red-500 text-white text-[10px] font-black rounded-full min-w-[17px] h-[17px] px-0.5 flex items-center justify-center">{unread > 99 ? "99+" : unread}</span>}
            </button>
          : <Link href="/conta?tab=notificacoes" className={btn} aria-label={zh ? "通知" : "Notificações"}><Icon name="bell" /></Link>}
        {onSettings
          ? <button type="button" onClick={onSettings} className={btn} aria-label={zh ? "设置" : "Configurações"}><Icon name="gear" /></button>
          : <Link href="/conta?tab=config" className={btn} aria-label={zh ? "设置" : "Configurações"}><Icon name="gear" /></Link>}
      </div>
    </div>
  );
}

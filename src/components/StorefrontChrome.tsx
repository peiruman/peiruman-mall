"use client";
// 商城前台外壳门控：/admin 与 /agent 使用独立后台顶栏，不显示商城 Header/公告条/页脚等前台元素。
// 根布局在软导航时不会重渲染，因此用 usePathname 在客户端同步切换显隐。
import { usePathname } from "next/navigation";

function isAdminPath(pathname: string | null) {
  return pathname === "/admin" || !!pathname?.startsWith("/admin/")
    || pathname === "/agent" || !!pathname?.startsWith("/agent/");
}

export function StorefrontOnly({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isAdminPath(pathname)) return null;
  return <>{children}</>;
}

export function StorefrontMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <main className={isAdminPath(pathname) ? "min-h-screen" : "min-h-[60vh]"}>
      {children}
    </main>
  );
}

// 个人中心手机端：隐藏商城页脚/WhatsApp 悬浮（服务入口在个人中心内），桌面保留
export function HideMobileOnConta({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isConta = pathname === "/conta" || pathname.startsWith("/conta/");
  return <div className={isConta ? "hidden md:block" : undefined}>{children}</div>;
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
export default function CookieBanner({ lang }: { lang: string }) {
  const [show, setShow] = useState(false);
  const zh = lang === "zh";
  useEffect(() => { if (!localStorage.getItem("pm_cookie_consent")) setShow(true); }, []);
  if (!show) return null;
  const choose = (v: string) => { localStorage.setItem("pm_cookie_consent", v); document.cookie = `pm_cookie_consent=${v};path=/;max-age=${86400 * 365};samesite=lax`; setShow(false); location.reload(); };
  return (
    <div role="dialog" aria-label="Cookies" className="fixed left-3 right-3 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] sm:left-auto sm:bottom-3 sm:max-w-md z-[60] max-h-[calc(100dvh-9rem)] overflow-y-auto bg-white border shadow-xl rounded-2xl p-4 text-sm">
      <p>{zh ? "我们使用 Cookie 保障购物车与语言偏好，统计 Cookie 需您同意（LGPD）。" : "Usamos cookies para carrinho e idioma. Cookies de análise só com seu consentimento (LGPD)."}
        <Link href="/politicas/privacidade" className="underline ml-1">{zh ? "隐私政策" : "Privacidade"}</Link></p>
      <div className="flex flex-wrap gap-2 mt-3">
        <button onClick={() => choose("all")} className="flex-1 min-w-[132px] whitespace-nowrap bg-brand text-white font-bold px-4 py-2.5 rounded-full">{zh ? "全部接受" : "Aceitar todos"}</button>
        <button onClick={() => choose("essential")} className="flex-1 min-w-[132px] whitespace-nowrap border font-bold px-4 py-2.5 rounded-full">{zh ? "仅必需" : "Só essenciais"}</button>
      </div>
    </div>
  );
}

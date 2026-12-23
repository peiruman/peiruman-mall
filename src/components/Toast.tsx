"use client";
// 统一 Toast 提示层：window.pmToast(msg, ok) 全局可用，替代 alert
export function toast(msg: string, ok = true) {
  if (typeof document === "undefined") return;
  let box = document.getElementById("pm-toasts");
  if (!box) { box = document.createElement("div"); box.id = "pm-toasts";
    box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;flex-direction:column;gap:8px";
    document.body.appendChild(box); }
  const el = document.createElement("div");
  el.textContent = msg;
  el.style.cssText = `background:${ok ? "rgb(var(--pm-brand-mid))" : "#b91c1c"};color:#fff;padding:12px 18px;border-radius:14px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:340px;font-size:14px`;
  box.appendChild(el); setTimeout(() => el.remove(), 4200);
}
export default function ToastHost() {
  if (typeof window !== "undefined") (window as any).pmToast = toast;
  return null;
}

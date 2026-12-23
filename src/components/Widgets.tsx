"use client";
import { useEffect, useState } from "react";
export function WhatsAppFloat() {
  const num = process.env.NEXT_PUBLIC_WHATSAPP;
  if (!num) return null;
  return <a href={`https://wa.me/${num}`} target="_blank" className="fixed bottom-5 right-5 z-50 bg-green-500 text-white w-14 h-14 rounded-full flex items-center justify-center text-2xl shadow-lg" aria-label="WhatsApp">💬</a>;
}
export function Countdown({ hours = 24 }: { hours?: number }) {
  const [left, setLeft] = useState("");
  useEffect(() => {
    const end = Date.now() + hours * 3600e3;
    const tick = () => {
      const d = Math.max(0, end - Date.now());
      const h = Math.floor(d / 3600e3), m = Math.floor(d % 3600e3 / 60e3), s = Math.floor(d % 60e3 / 1000);
      setLeft(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    };
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, [hours]);
  return <span className="font-mono font-bold">{left}</span>;
}

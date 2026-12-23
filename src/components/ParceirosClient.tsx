"use client";
import { useEffect, useState } from "react";
import { brl } from "@/lib/utils";

// /parceiros 落地页客户端件：来源追踪（UTM/ref）、注册按钮透传、Pixel 事件、佣金计算器。
// 注册来源暂无 DB 字段（register API / AgentProfile 无 source），只存 localStorage(pm_ref)
// 并把参数带到注册链接，后续接字段时可直接读 pm_ref。

const TRACK_KEYS = ["ref", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

type Track = Partial<Record<(typeof TRACK_KEYS)[number], string>>;

function readStoredTrack(): Track {
  try {
    const raw = localStorage.getItem("pm_ref");
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      const out: Track = {};
      for (const k of TRACK_KEYS) if (typeof parsed[k] === "string" && parsed[k]) out[k] = parsed[k].slice(0, 120);
      return out;
    }
    if (typeof raw === "string" && raw) return { ref: raw.slice(0, 120) }; // 兼容纯字符串旧值
  } catch {}
  return {};
}

function consentAll(): boolean {
  return document.cookie.split(";").some(c => c.trim() === "pm_cookie_consent=all");
}

// Pixel 事件：现有 Pixels 注入受 Cookie 同意门控（未同意不注入 fbq/ttq），
// 这里再双重确认同意且全局函数存在才触发，绝不绕过同意。
function pixelTrack(event: "ViewContent" | "Lead") {
  try {
    if (!consentAll()) return;
    const w = window as any;
    if (typeof w.fbq === "function")
      w.fbq("track", event, { content_name: "parceiros", content_category: "agent_recruitment" });
    if (w.ttq && typeof w.ttq.track === "function")
      w.ttq.track(event, { content_name: "parceiros", content_category: "agent_recruitment" });
  } catch {}
}

// 页面挂载：把 URL 里的 ref/UTM 存入 localStorage(pm_ref)，并触发 ViewContent。
export function ParceirosTracker() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const incoming: Track = {};
      for (const k of TRACK_KEYS) {
        const v = params.get(k)?.trim();
        if (v) incoming[k] = v.slice(0, 120);
      }
      if (Object.keys(incoming).length) {
        // 新来源覆盖旧的同名字段，其余保留；带上首次/最近落地时间便于日后归因
        const prev = readStoredTrack();
        localStorage.setItem("pm_ref", JSON.stringify({
          ...prev, ...incoming,
          landing: "/parceiros",
          updatedAt: new Date().toISOString(),
        }));
      }
    } catch {}
    pixelTrack("ViewContent");
  }, []);
  return null;
}

export function registerHrefWithTrack(): string {
  const base = "/conta?tab=register&role=agent";
  try {
    const params = new URLSearchParams(window.location.search);
    const track = readStoredTrack();
    const qs = new URLSearchParams();
    for (const k of TRACK_KEYS) {
      const v = params.get(k)?.trim() || track[k];
      if (v) qs.set(k, v.slice(0, 120));
    }
    const extra = qs.toString();
    return extra ? `${base}&${extra}` : base;
  } catch {
    return base;
  }
}

// 注册按钮：挂载后把 ref/UTM 透传到注册链接，点击触发 Lead。
export function ParceirosRegisterLink({ label, className }: { label: string; className?: string }) {
  const [href, setHref] = useState("/conta?tab=register&role=agent");
  useEffect(() => { setHref(registerHrefWithTrack()); }, []);
  return (
    <a href={href} onClick={() => pixelTrack("Lead")} className={className}>{label}</a>
  );
}

export interface ParceirosLevel { level: string; namePt: string; nameZh: string; rate: number }

// 佣金计算器：售价 × 月销量 × 等级佣金率（等级率来自后台 AgentLevelConfig）。
export function CommissionCalculator({ zh, levels }: { zh: boolean; levels: ParceirosLevel[] }) {
  const [price, setPrice] = useState("79.90");
  const [qty, setQty] = useState("30");
  const priceNum = Math.max(0, parseFloat(price.replace(",", ".")) || 0);
  const qtyNum = Math.max(0, Math.floor(parseFloat(qty) || 0));
  const monthlySales = priceNum * qtyNum;
  const inputCls = "w-full border border-neutral-300 px-4 py-3 text-base font-bold outline-none focus:border-black";
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.14em] text-neutral-500">
            {zh ? "单件售价 (R$)" : "Preço de venda (R$)"}
          </span>
          <input inputMode="decimal" type="number" min="0" step="0.01" value={price}
            onChange={e => setPrice(e.target.value)} className={inputCls} aria-label={zh ? "单件售价" : "Preço de venda"} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.14em] text-neutral-500">
            {zh ? "每月销量（件）" : "Vendas por mês (un.)"}
          </span>
          <input inputMode="numeric" type="number" min="0" step="1" value={qty}
            onChange={e => setQty(e.target.value)} className={inputCls} aria-label={zh ? "每月销量" : "Vendas por mês"} />
        </label>
      </div>
      <p className="mt-3 text-sm text-neutral-500">
        {zh ? "月销售额约" : "Faturamento mensal estimado"}:{" "}
        <strong className="text-black">{brl(monthlySales)}</strong>
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {levels.map(l => (
          <div key={l.level} className="border border-neutral-200 p-4">
            <div className="text-[11px] font-black uppercase tracking-[0.14em] text-neutral-500">
              {zh ? l.nameZh : l.namePt} · {Math.round(l.rate * 1000) / 10}%
            </div>
            <div className="mt-1 text-2xl font-black tracking-tight">{brl(monthlySales * l.rate)}</div>
            <div className="mt-0.5 text-xs text-neutral-500">{zh ? "预计月佣金" : "comissão mensal estimada"}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-neutral-400">
        {zh
          ? "试算为估算值：按等级佣金率 × 售价计算，实际佣金以订单结算为准（单品佣金率、优惠与退款扣回都会影响到账金额）。"
          : "Simulação estimada: taxa do nível × preço de venda. A comissão real segue a liquidação de cada pedido (taxa por produto, descontos e estorno em devoluções afetam o valor final)."}
      </p>
    </div>
  );
}

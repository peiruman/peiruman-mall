"use client";
// 代理套餐对比 + 开通入口（开关关闭时显示全功能免费）
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";

export default function PlanCompare({ zh, state, isAgent }: { zh: boolean; state: any; isAgent?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!state.enabled) return (
    <section className="border rounded-3xl p-6 bg-white">
      <div className="font-black text-lg">{zh ? "当前全部免费、全功能开放" : "Tudo grátis e liberado por enquanto"}</div>
      <p className="text-sm text-gray-500 mt-1">{zh
        ? "一件铺货、代发、绑域名、全部模板、AI、优惠券、弃购挽回都可用。以后开放付费版时这里会显示套餐对比。"
        : "Produtos, envio pela central, domínio, temas, IA, cupons e recuperação de carrinho liberados."}</p>
    </section>);
  const rows: [string, string, string][] = zh ? [
    ["一件铺货 + 总部代发", "✓", "✓"], ["三级域名店铺", "✓", "✓"],
    ["绑定自有域名", "—", "✓"], ["店铺模板", "3 套", "全部 10 套"],
    ["AI 生成次数/月", `${state.freeAiQuota} 次`, `${state.paidAiQuota} 次`],
    ["自建优惠券/促销", "—", "✓"], ["弃购挽回", "—", "✓"],
    ["佣金档位", "基础档", `+${(state.commissionBonus * 100).toFixed(0)} 个百分点`],
    ["佣金可提现", "签收后等待期", `签收后 ${state.paidWithdrawWaitDays} 天（快提现）`],
  ] : [
    ["Publicar produtos + envio pela central", "✓", "✓"], ["Loja com subdomínio", "✓", "✓"],
    ["Domínio próprio", "—", "✓"], ["Temas da loja", "3 temas", "Todos os 10"],
    ["IA por mês", `${state.freeAiQuota}x`, `${state.paidAiQuota}x`],
    ["Cupons e promoções próprias", "—", "✓"], ["Recuperação de carrinho", "—", "✓"],
    ["Comissão", "Base", `+${(state.commissionBonus * 100).toFixed(0)} p.p.`],
    ["Saque da comissão", "Prazo padrão", `${state.paidWithdrawWaitDays} dias após entrega`],
  ];
  const subscribe = async () => {
    setBusy(true);
    const d = await callApi("/api/agent", { action: "plan.subscribe" });
    setBusy(false);
    if (d.initPoint) { location.href = d.initPoint; return; }
    if (d.message) setMsg(d.message);
    if (d.ok) router.refresh();
  };
  const cancel = async () => {
    setBusy(true);
    const d = await callApi("/api/agent", { action: "plan.cancel" });
    setBusy(false);
    if (d.message) setMsg(d.message);
    if (d.ok) router.refresh();
  };
  return (
    <section className="border rounded-3xl p-6 bg-white space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <div className="font-black text-xl">{zh ? "免费版 vs 付费版" : "Grátis vs Pro"}</div>
          <p className="text-sm text-gray-500">{zh ? "工具月费，随时可取消，不收加盟费。" : "Mensalidade de ferramentas, cancele quando quiser, sem taxa de adesão."}</p>
        </div>
        <div className="text-right">
          <div className="text-3xl font-black">R$ {state.price.toFixed(2)}<span className="text-sm text-gray-400">/{zh ? "月" : "mês"}</span></div>
          {isAgent && (state.paid
            ? <div className="text-sm font-bold text-green-700">{zh ? "付费版生效中" : "Plano Pro ativo"}
                {state.expiresAt ? ` · ${zh ? "到期" : "até"} ${new Date(state.expiresAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}` : ""}</div>
            : <div className="text-sm text-gray-500">{zh ? "你现在是免费版" : "Você está no plano grátis"}</div>)}
        </div>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left">
          <th className="py-2 pr-3">{zh ? "功能" : "Recurso"}</th>
          <th className="py-2 pr-3">{zh ? "免费版" : "Grátis"}</th>
          <th className="py-2">{zh ? "付费版" : "Pro"}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r[0]} className="border-b last:border-0">
            <td className="py-2 pr-3">{r[0]}</td>
            <td className="py-2 pr-3 text-gray-500">{r[1]}</td>
            <td className="py-2 font-bold">{r[2]}</td></tr>))}
        </tbody></table></div>
      {msg && <p className="text-sm font-bold text-brand">{msg}</p>}
      {isAgent ? (state.paid
        ? <button disabled={busy} onClick={cancel} className="border font-bold px-6 py-3 rounded-full disabled:opacity-50">
            {zh ? "取消付费版" : "Cancelar Pro"}</button>
        : <button disabled={busy} onClick={subscribe} className="bg-black text-white font-bold px-8 py-3 rounded-full disabled:opacity-50">
            {busy ? "..." : zh ? "开通付费版" : "Ativar o Pro"}</button>)
        : <a href="/conta?tab=register&role=agent" className="inline-block bg-black text-white font-bold px-8 py-3 rounded-full">
            {zh ? "成为代理" : "Quero ser revendedor"}</a>}
      <p className="text-xs text-gray-400">{zh
        ? "开通走 Mercado Pago 订阅自动扣款；未配置收款密钥时为演示开通，不真实收费。"
        : "Assinatura via Mercado Pago; sem chaves configuradas, ativação é demonstração sem cobrança."}</p>
    </section>);
}

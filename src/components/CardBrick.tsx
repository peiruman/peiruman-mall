"use client";
import { useEffect, useRef, useState } from "react";
// Mercado Pago Bricks 信用卡表单：有 Public Key 时加载官方 SDK token 化（卡号不进我方服务器，含3DS挑战）；
// 未配置时演示表单生成 DEMO token 并明确标注。
declare global { interface Window { MercadoPago?: any } }
export default function CardBrick({ amount, zh, onToken }: { amount: number; zh: boolean; onToken: (t: any) => void }) {
  const [pubKey, setPubKey] = useState<string | null>(null);
  const [demo, setDemo] = useState({ number: "", name: "", exp: "", cvv: "", doc: "" });
  const mounted = useRef(false);
  useEffect(() => { fetch("/api/payments/config").then(r => r.json()).then(d => setPubKey(d.publicKey || "")).catch(() => setPubKey("")); }, []);
  useEffect(() => {
    if (!pubKey || mounted.current) return; mounted.current = true;
    const script = document.createElement("script");
    script.src = "https://sdk.mercadopago.com/js/v2";
    script.onload = async () => {
      try {
        const mp = new window.MercadoPago(pubKey, { locale: "pt-BR" });
        const bricks = mp.bricks();
        await bricks.create("cardPayment", "mp-card-brick", {
          initialization: { amount: Math.max(0.01, amount) },
          customization: { paymentMethods: { maxInstallments: 12 } },
          callbacks: {
            onReady: () => {},
            onSubmit: (formData: any) => new Promise<void>((resolve) => {
              onToken({ cardToken: formData.token, paymentMethodId: formData.payment_method_id,
                issuerId: formData.issuer_id, installments: formData.installments });
              resolve();
            }),
            onError: (e: any) => console.error(e),
          },
        });
      } catch (e) { console.error(e); }
    };
    document.body.appendChild(script);
  }, [pubKey]); // eslint-disable-line
  if (pubKey === null) return <p className="text-sm text-gray-400">{zh ? "加载支付表单…" : "Carregando pagamento…"}</p>;
  if (pubKey) return <div><div id="mp-card-brick" /><p className="text-xs text-gray-400 mt-1">Mercado Pago Bricks · 3D Secure</p></div>;
  const input = "w-full border rounded-xl px-4 py-3";
  const emit = (d: any) => { setDemo(d);
    const digits = d.number.replace(/\D/g, "");
    if (digits.length >= 13 && d.cvv.length >= 3 && d.name)
      onToken({ cardToken: `DEMO-TOKEN-${digits.slice(-4)}`, paymentMethodId: digits.startsWith("4") ? "visa" : "master", installments: 1, demo: true });
    else onToken(null);
  };
  return <div className="space-y-2">
    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
      {zh ? "演示模式：未配置 Mercado Pago Public Key，卡表单为演示 token 化，不真实扣款。配置后自动切换官方 Bricks。" :
        "Modo demonstração: sem Public Key do Mercado Pago. Configure para ativar o Bricks oficial."}</p>
    <input className={input} placeholder={zh ? "卡号 4242 4242 4242 4242" : "Número do cartão"} inputMode="numeric" value={demo.number}
      onChange={e => emit({ ...demo, number: e.target.value.replace(/[^\d ]/g, "").slice(0, 19) })} />
    <input className={input} placeholder={zh ? "持卡人姓名" : "Nome no cartão"} value={demo.name} onChange={e => emit({ ...demo, name: e.target.value })} />
    <div className="grid grid-cols-3 gap-2">
      <input className={input} placeholder="MM/AA" value={demo.exp} onChange={e => emit({ ...demo, exp: e.target.value })} />
      <input className={input} placeholder="CVV" inputMode="numeric" value={demo.cvv} onChange={e => emit({ ...demo, cvv: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
      <input className={input} placeholder="CPF" value={demo.doc} onChange={e => emit({ ...demo, doc: e.target.value })} />
    </div>
  </div>;
}

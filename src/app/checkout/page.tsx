"use client";
import { useEffect, useState } from "react";
import { getCart, setCart, CartItem } from "@/components/cart";
import { brl, installments } from "@/lib/utils";
import CardBrick from "@/components/CardBrick";
import { validateCpf, validateCnpj } from "@/lib/identity";
import { usePixDiscountPercent } from "@/components/PixDiscountProvider";
import { formatPixDiscountPercent } from "@/lib/pixDiscount";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
export default function Checkout() {
  const pixDiscountPercent = usePixDiscountPercent();
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  const [items, setItems] = useState<CartItem[]>([]);
  const [form, setForm] = useState<any>({ name: "", email: "", phone: "", document: "", cep: "", street: "", number: "", complement: "", district: "", city: "", uf: "SP" });
  const [method, setMethod] = useState("pix");
  const [inst, setInst] = useState(1);
  const [coupon, setCoupon] = useState(""); const [discount, setDiscount] = useState(0); const [couponMsg, setCouponMsg] = useState("");
  const [card, setCard] = useState<any>(null); const [giftCode, setGiftCode] = useState(""); const [giftBal, setGiftBal] = useState(0); const [giftMsg, setGiftMsg] = useState(""); const [draftDiscount, setDraftDiscount] = useState(0); const [walletBal, setWalletBal] = useState(0); const [useWallet, setUseWallet] = useState(false);
  const [result, setResult] = useState<any>(null); const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [quoteMsg, setQuoteMsg] = useState("");
  const [quote, setQuote] = useState<any>(null); const [quoteErr, setQuoteErr] = useState(""); // 服务端报价（含活动折扣）为总价口径
  const [paid, setPaid] = useState(false);
  // Pix/boleto 扫码付款后轮询订单状态（webhook 更新），变已付款自动跳订单详情
  useEffect(() => {
    if (!result?.code || paid) return;
    if (result.payment?.status === "approved") { setPaid(true); return; }
    if (!result.payment?.qrCode && !result.payment?.ticketUrl) return;
    let stop = false;
    const check = async () => {
      try {
        const d = await (await fetch(`/api/account/orders/${result.code}`, { cache: "no-store" })).json();
        const o = d.order;
        if (!stop && o && (o.paymentStatus === "paid" || ["paid", "shipped", "delivered"].includes(o.status))) setPaid(true);
      } catch {}
    };
    check();
    const t = setInterval(check, 3000);
    const end = setTimeout(() => clearInterval(t), 30 * 60 * 1000); // 预留30分钟后停轮询
    return () => { stop = true; clearInterval(t); clearTimeout(end); };
  }, [result, paid]);
  useEffect(() => {
    if (!paid || !result?.code) return;
    const t = setTimeout(() => { location.href = `/conta/pedido/${result.code}`; }, 1800);
    return () => clearTimeout(t);
  }, [paid, result]);
  const [authChecked, setAuthChecked] = useState(false);
  const [emailVerified, setEmailVerified] = useState(true); // 默认 true 防闪烁，登录态返回后更新
  const [verifyMsg, setVerifyMsg] = useState(""); const [verifyCooldown, setVerifyCooldown] = useState(0);
  useEffect(() => { if (verifyCooldown <= 0) return; const t = setTimeout(() => setVerifyCooldown(verifyCooldown - 1), 1000); return () => clearTimeout(t); }, [verifyCooldown]);
  useEffect(() => { // 结算必须先登录/注册，订单自动归户到我的账户，不用记订单号
    fetch("/api/auth/me").then(r => r.json()).then(d => {
      if (!d.user) { location.href = "/conta?next=/checkout"; return; }
      setEmailVerified(!!d.user.emailVerified);
      setForm((f: any) => ({ ...f, name: f.name || d.user.name || "", email: d.user.email || f.email, document: d.user.document || f.document || "", phone: f.phone || d.user.phone || "" }));
      setAuthChecked(true);
    }).catch(() => { location.href = "/conta?next=/checkout"; });
  }, []);
  useEffect(() => {
    setItems(getCart());
    try {
      const saved = JSON.parse(localStorage.getItem("pm_address") || "null");
      if (saved) setForm((f: any) => ({ ...f, ...saved, document: saved.document || f.document || "", email: f.email || saved.email || "" }));
    } catch {}
    setDraftDiscount(parseFloat(sessionStorage.getItem("pm_draft_discount") || "0") || 0);
  }, []);
  // 弃购捕获：填了邮箱/电话且有商品，记录待挽回（下单成功自动标记 recovered）
  useEffect(() => {
    if (!items.length || !(form.email?.includes("@") || form.phone?.replace(/\D/g, "").length >= 10)) return;
    const t = setTimeout(() => fetch("/api/cart/abandoned", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email, phone: form.phone, name: form.name, items }) })
      .then(r => r.json()).then(d => { if (d.token) sessionStorage.setItem("pm_abandoned_token", d.token); }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [form.email, form.phone, items]);
  const maskCep = (v: string) => v.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
  const maskPhone = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 11);
    if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return d;
  };
  const maskDocument = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 14);
    if (d.length > 11) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, (m,a,b,c,e,f)=>`${a}.${b}.${c}/${e}${f?"-"+f:""}`);
    return d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, (m,a,b,c,e)=>`${a}.${b}.${c}${e?"-"+e:""}`).replace(/\.$/,"");
  };
  const docDigits = String(form.document || "").replace(/\D/g, "");
  const docValid = docDigits.length === 11 ? validateCpf(docDigits) : docDigits.length === 14 ? validateCnpj(docDigits) : false;
  const [cepMsg, setCepMsg] = useState("");
  const lookupCep = async (cep: string) => {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepMsg(zh ? "查询地址中..." : "Buscando endereço...");
    try {
      const r = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const d = await r.json();
      if (d.erro) { setCepMsg(zh ? "CEP 未找到，请手动填写" : "CEP não encontrado, preencha manualmente"); return; }
      setForm((f: any) => ({ ...f, street: d.logradouro || f.street, district: d.bairro || f.district, city: d.localidade || f.city, uf: d.uf || f.uf }));
      setCepMsg(zh ? "地址已自动填充 ✓" : "Endereço preenchido ✓");
    } catch { setCepMsg(zh ? "地址查询失败，请手动填写" : "Falha ao buscar CEP, preencha manualmente"); }
  };
  const localSubtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const [freight, setFreight] = useState(0);
  const couponApplied = discount > 0 && coupon.trim() !== "";
  useEffect(() => { // 服务端报价：小计/运费/活动折扣/券与Pix取大，总价以报价为准
    if (!items.length) { setQuote(null); return; }
    const t = setTimeout(() => fetch("/api/orders/quote", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, form: { cep: form.cep }, method, couponCode: couponApplied ? coupon.trim() : undefined }) })
      .then(r => r.json())
      .then(d => { if (d.ok) { setQuote(d); setFreight(d.freight); setQuoteErr(""); } else setQuoteErr(d.error || ""); })
      .catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [form.cep, items, method, couponApplied, coupon]);
  // 有报价用报价分项；无报价（首次/失败）用本地估算兜底。券与 Pix 不叠加口径与服务端一致。
  const subtotal = quote?.subtotal ?? localSubtotal;
  const promoDiscount = quote?.promoDiscount || 0;
  const pixRaw = quote ? (quote.pixRaw || 0) : (method === "pix" ? Math.round(localSubtotal * pixDiscountPercent) / 100 : 0);
  const couponRawShown = quote ? (quote.couponRaw || 0) : discount;
  const appliedCoupon = quote ? (quote.couponDiscount || 0)
    : (discount > 0 && (discount >= pixRaw || pixRaw === 0) ? discount : 0);
  const pixDiscount = quote ? (quote.pixDiscount || 0) : (appliedCoupon > 0 ? 0 : pixRaw);
  const appliedBenefit = quote ? quote.appliedBenefit
    : appliedCoupon > 0 ? "coupon" : pixDiscount > 0 ? "pix" : null;
  const quoteBase = quote ? quote.total : Math.max(0, localSubtotal + freight - appliedCoupon - pixDiscount);
  const walletUsed = useWallet ? Math.min(walletBal, Math.max(0, quoteBase - draftDiscount)) : 0;
  const giftUsed = Math.min(giftBal, Math.max(0, quoteBase - draftDiscount - walletUsed));
  const total = Math.max(0, quoteBase - draftDiscount - walletUsed - giftUsed);
  const applyGift = async () => {
    const res = await fetch("/api/gift-cards/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: giftCode }) });
    const d = await res.json();
    if (d.ok) { setGiftBal(d.balance); setGiftMsg(zh ? `礼品卡余额 ${brl(d.balance)}` : `Saldo do vale-presente: ${brl(d.balance)}`); }
    else { setGiftBal(0); setGiftMsg(d.error || (zh ? "礼品卡无效" : "Vale-presente inválido")); }
  };
  // 钱包余额登录后按本人账号查询（不再按表单邮箱查，防查他人余额）；未验证邮箱返回 0
  useEffect(() => { if (!authChecked) return; fetch(`/api/account/wallet`).then(r=>r.json()).then(d=>setWalletBal(d.ok ? (d.balance||0) : 0)).catch(()=>{}); }, [authChecked]);
  const maxInst = installments(total).n;
  const set = (k: string, v: string) => setForm({ ...form, [k]: v });
  const applyCoupon = async () => {
    const res = await fetch("/api/coupons/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: coupon, subtotal, agentSlug: items.find(i => i.agentSlug)?.agentSlug }) });
    const data = await res.json();
    if (data.ok) { setDiscount(data.discount);
      setCouponMsg(method === "pix"
        ? (data.discount >= pixRaw
          ? (zh ? `优惠券优惠 ${brl(data.discount)} 大于 Pix 优惠 ${brl(pixRaw)}，已用优惠券（不叠加）` : `Cupom de ${brl(data.discount)} maior que o Pix (${brl(pixRaw)}): cupom aplicado, sem acumular.`)
          : (zh ? `Pix 优惠 ${brl(pixRaw)} 大于优惠券 ${brl(data.discount)}，已用 Pix 优惠，优惠券保留未核销` : `Pix (${brl(pixRaw)}) maior que o cupom (${brl(data.discount)}): desconto Pix aplicado e o cupom fica guardado.`))
        : (zh ? "优惠券已使用" : "Cupom aplicado!")); }
    else { setDiscount(0); setCouponMsg(data.error || (zh ? "优惠券无效" : "Cupom inválido")); }
  };
  const submit = async (e: any) => {
    e.preventDefault(); setError(""); setQuoteMsg("");
    if (!docValid) { setError(zh ? "请在收货人区填写正确的 CPF（11位）或 CNPJ（14位），开票需要" : "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para a NF-e"); document.getElementById("checkout-document")?.focus(); document.getElementById("checkout-document")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    setLoading(true);
    if (method === "card" && !card?.cardToken) { setLoading(false); setError(zh ? "请填写信用卡信息" : "Preencha os dados do cartão"); return; }
    let deviceId = localStorage.getItem("pm_device_id");
    if (!deviceId) { deviceId = `dev-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`; localStorage.setItem("pm_device_id", deviceId); }
    const payload = { items, form, method, installments: card?.installments || inst, couponCode: appliedCoupon > 0 ? coupon : undefined, // Pix 胜出时不传券码，优惠券不核销
      channel: items.find(i => i.channel)?.channel || localStorage.getItem("pm_channel") || undefined,
      cardToken: card?.cardToken, paymentMethodId: card?.paymentMethodId, issuerId: card?.issuerId, walletUsed, deviceId,
      giftCardCode: giftUsed > 0 ? giftCode : undefined,
      draftToken: sessionStorage.getItem("pm_draft_token") || undefined,
      abandonedToken: sessionStorage.getItem("pm_abandoned_token") || undefined };
    // 先拿10分钟报价快照，价格变化时提示重新确认；幂等键防双击/重试重复下单
    const qRes = await fetch("/api/orders/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const q = await qRes.json();
    if (!q.ok) { setLoading(false); setError(q.error || "Erro"); return; }
    if (Math.abs(q.total - walletUsed - giftUsed - draftDiscount - total) > 0.01) {
      setLoading(false);
      setQuote(q); setFreight(q.freight); // 同步新报价到摘要，确认后再点即按新价下单，不死循环
      setQuoteMsg(zh ? `价格已更新：新总价 ${brl(Math.max(0, q.total - walletUsed - giftUsed - draftDiscount))}（报价10分钟有效），请确认后再次点击下单。` : `Preço atualizado: ${brl(Math.max(0, q.total - walletUsed - giftUsed - draftDiscount))} (cotação válida por 10 min). Confirme e clique novamente.`);
      if (typeof q.couponRaw === "number" && q.couponRaw > 0) setDiscount(q.couponRaw);
      return;
    }
    let reqId = sessionStorage.getItem("pm_client_request_id");
    if (!reqId) { reqId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem("pm_client_request_id", reqId); }
    const res = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, quoteId: q.quoteId, clientRequestId: reqId }) });
    const data = await res.json(); setLoading(false);
    if (data.ok) { sessionStorage.removeItem("pm_client_request_id"); sessionStorage.removeItem("pm_draft_token"); sessionStorage.removeItem("pm_draft_discount"); sessionStorage.removeItem("pm_abandoned_token"); try { localStorage.setItem("pm_address", JSON.stringify(form)); } catch {} setResult(data); setCart([]); }
    else if (data.code === "QUOTE_CHANGED" || data.code === "QUOTE_EXPIRED") {
      if (data.newQuote) { setQuote(data.newQuote); if (typeof data.newQuote.freight === "number") setFreight(data.newQuote.freight); }
      setQuoteMsg(zh ? `价格已变化，新总价 ${brl(data.newQuote?.total || 0)}，请重新确认后下单。` : `Preço alterado: ${brl(data.newQuote?.total || 0)}. Confirme novamente.`);
    }
    else if (data.code === "LOGIN_REQUIRED") location.href = "/conta?next=/checkout";
    else setError(data.error || "Erro");
  };
  if (result) return (
    <div className="max-w-2xl mx-auto px-4 py-14 text-center">
      <div className="text-6xl">🎉</div>
      <h1 className="mt-4 text-3xl font-black">{zh ? "下单成功！" : "Pedido criado!"}</h1>
      <p className="mt-2 text-gray-600">{zh ? "订单号" : "Número do pedido"}: <b>{result.code}</b> · {brl(result.total)}</p>
      {paid
        ? <div className="mt-5 bg-green-50 border border-green-300 rounded-2xl p-4 font-bold text-green-800">✅ {zh ? "付款成功！正在跳转到订单详情..." : "Pagamento confirmado! Indo para o pedido..."}</div>
        : (result.payment?.qrCode || result.payment?.ticketUrl) && result.payment?.status !== "failed" &&
          <p className="mt-3 text-sm text-gray-500 animate-pulse">⏳ {zh ? "等待付款确认中，付完会自动跳转，不用刷新..." : "Aguardando confirmação do pagamento, você será redirecionado automaticamente..."}</p>}
      {result.reservedUntil && <p className="mt-3 text-sm text-amber-700">⏰ {zh ? `库存已预留，请在 ${result.paymentTimeoutMinutes || 30} 分钟内完成付款，超时自动释放。` : `Estoque reservado por ${result.paymentTimeoutMinutes || 30} min. Pague para confirmar.`}</p>}
      {result.payment?.demo && <div className="mt-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-800">{result.payment.message}</div>}
      {result.payment?.status === "failed" && <div className="mt-5 bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700">{result.payment.error || (zh ? "支付失败，请换一种付款方式重试" : "Pagamento falhou, tente outro método")}</div>}
      {result.payment?.qrCode && <div className="mt-5 border rounded-2xl p-4 text-center"><p className="font-bold mb-2">Pix — {zh ? "扫码或复制付款" : "escaneie ou copie"}</p>
        {result.payment.qrCodeBase64 && <img src={`data:image/png;base64,${result.payment.qrCodeBase64}`} alt="QR Code Pix" className="w-52 h-52 mx-auto" />}
        <textarea readOnly value={result.payment.qrCode} className="w-full border rounded-xl p-3 text-xs mt-2" rows={3} />
        <button onClick={() => navigator.clipboard?.writeText(result.payment.qrCode)} className="mt-2 bg-brand text-white font-bold px-5 py-2 rounded-full text-sm">{zh ? "复制 Pix 码" : "Copiar código Pix"}</button></div>}
      {result.payment?.ticketUrl && <a href={result.payment.ticketUrl} target="_blank" className="inline-block mt-5 bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "打开boleto" : "Abrir boleto"}</a>}
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <a href="/conta?tab=pedidos" className="bg-brand text-white font-bold px-7 py-3.5 rounded-full">📦 {zh ? "查看我的订单" : "Ver meus pedidos"}</a>
        <a href="/produtos" className="border border-gray-300 font-bold px-7 py-3.5 rounded-full">{zh ? "继续购物" : "Continuar comprando"}</a>
      </div>
      <p className="mt-4 text-sm text-gray-500">{zh ? "订单已保存到你的账户，随时在「我的订单」查看；也可备用订单号+邮箱查询。" : "Pedido salvo na sua conta, veja em Meus pedidos. Também pode rastrear pelo número + e-mail."}</p>
    </div>);
  const input = "w-full border rounded-xl px-4 py-3";
  if (!authChecked) return <div className="max-w-2xl mx-auto px-4 py-16 text-center text-gray-500">{zh ? "正在确认登录状态..." : "Verificando login..."}</div>;
  if (items.length === 0) return (
    <div className="max-w-2xl mx-auto px-4 py-16 text-center">
      <div className="text-6xl">🛒</div>
      <h1 className="mt-4 text-2xl font-black">{zh ? "购物车是空的" : "Seu carrinho está vazio"}</h1>
      <p className="mt-2 text-gray-500">{zh ? "先挑选产品再结账。" : "Escolha produtos antes de finalizar."}</p>
      <a href="/produtos" className="inline-block mt-5 bg-brand text-white font-bold px-7 py-3 rounded-full">{zh ? "去逛产品" : "Ver produtos"}</a>
    </div>);
  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-black">{zh ? "结账" : "Finalizar compra"}</h1>
      <ol className="mt-4 flex items-center gap-2 text-xs sm:text-sm font-bold text-gray-400">
        <li className="text-brand">1. {zh ? "购物车" : "Carrinho"}</li><li>›</li>
        <li className="text-brand">2. {zh ? "地址与付款" : "Entrega e pagamento"}</li><li>›</li>
        <li>3. {zh ? "确认" : "Confirmação"}</li>
      </ol>
      <form onSubmit={submit} className="mt-6 grid md:grid-cols-5 gap-6">
        <div className="md:col-span-3 space-y-5">
          <section className="border rounded-2xl p-5 space-y-3">
            <h2 className="font-black">{zh ? "收货人" : "Seus dados"}</h2>
            <input required className={input} placeholder={zh ? "姓名" : "Nome completo"} value={form.name} onChange={e => set("name", e.target.value)} />
            <div className="grid sm:grid-cols-2 gap-3">
              <input required type="email" readOnly className={`${input} bg-gray-50 text-gray-500`} placeholder="E-mail" value={form.email} title={zh ? "下单邮箱为账户邮箱" : "E-mail da conta"} />
              <input required inputMode="tel" className={input} placeholder="WhatsApp 必填 (11) 99999-9999" value={form.phone} onChange={e => set("phone", maskPhone(e.target.value))} />
            </div>
            <div>
              <label htmlFor="checkout-document" className="block text-sm font-bold mb-1.5">CPF / CNPJ <span className="text-red-600">*</span> <span className="font-normal text-gray-500">{zh ? "（必填，开票 NF-e 用）" : "(obrigatório para NF-e)"}</span></label>
              <input id="checkout-document" required inputMode="numeric" autoComplete="off" className={`${input} ${docDigits.length >= 11 && !docValid ? "border-red-500" : docValid ? "border-green-600" : ""}`} placeholder="000.000.000-00" value={form.document} onChange={e => set("document", maskDocument(e.target.value))} />
              {docValid
                ? <p className="text-xs text-green-700 mt-1">✓ {docDigits.length === 14 ? "CNPJ" : "CPF"} {zh ? "校验通过" : "válido"}</p>
                : docDigits.length >= 11
                  ? <p className="text-xs text-red-600 mt-1">{zh ? "校验位不正确，请核对号码" : "Dígitos verificadores incorretos, confira o número"}</p>
                  : <p className="text-xs text-gray-500 mt-1">{zh ? "个人填 11 位 CPF，公司填 14 位 CNPJ" : "Pessoa física: CPF de 11 dígitos · Empresa: CNPJ de 14 dígitos"}</p>}
            </div>
          </section>
          <section className="border rounded-2xl p-5 space-y-3">
            <h2 className="font-black">{zh ? "收货地址" : "Endereço de entrega"}</h2>
            <div className="grid grid-cols-3 gap-3">
              <input required className={input} placeholder="CEP 00000-000" inputMode="numeric" value={form.cep} onChange={e => { const v = maskCep(e.target.value); set("cep", v); lookupCep(v); }} />
              <input required className={`${input} col-span-2`} placeholder={zh ? "街道" : "Rua / Avenida"} value={form.street} onChange={e => set("street", e.target.value)} />
            </div>
            {cepMsg && <p className="text-xs text-gray-500">{cepMsg}</p>}
            <div className="grid grid-cols-3 gap-3">
              <input required className={input} placeholder={zh ? "门牌号" : "Número"} value={form.number} onChange={e => set("number", e.target.value)} />
              <input className={`${input} col-span-2`} placeholder={zh ? "补充（公寓等）" : "Complemento"} value={form.complement} onChange={e => set("complement", e.target.value)} />
            </div>
            <div className="grid grid-cols-[1fr_1fr_76px] gap-3">
              <input required className={input} placeholder={zh ? "区" : "Bairro"} value={form.district} onChange={e => set("district", e.target.value)} />
              <input required className={input} placeholder={zh ? "城市" : "Cidade"} value={form.city} onChange={e => set("city", e.target.value)} />
              <select className={input} value={form.uf} onChange={e => set("uf", e.target.value)}>{UFS.map(u => <option key={u}>{u}</option>)}</select>
            </div>
          </section>
          <section className="border rounded-2xl p-5 space-y-3">
            <h2 className="font-black">{zh ? "付款方式" : "Pagamento"}</h2>
            {[["pix", pixDiscountPercent > 0
              ? (zh ? `Pix（减${formatPixDiscountPercent(pixDiscountPercent)}%，推荐）` : `Pix (-${formatPixDiscountPercent(pixDiscountPercent)}% OFF)`)
              : (zh ? "Pix（推荐）" : "Pix (recomendado)")],
              ["card", zh ? "信用卡分期" : "Cartão de crédito"], ["boleto", "Boleto"]].map(([v, label]) => (
              <label key={v} className={`flex items-center gap-3 border rounded-xl p-4 cursor-pointer ${method === v ? "border-brand bg-cream" : ""}`}>
                <input type="radio" checked={method === v} onChange={() => setMethod(v)} /><span className="font-semibold">{label}</span>
              </label>))}
            {method === "card" && <><select className={input} value={inst} onChange={e => setInst(parseInt(e.target.value))}>
              {Array.from({ length: maxInst }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}x {brl(total / n)} (total {brl(total)})</option>)}
            </select><CardBrick amount={total} zh={zh} onToken={setCard} /></>}
          </section>
        </div>
        <aside className="md:col-span-2">
          <div className="border rounded-2xl p-5 space-y-3 md:sticky md:top-28">
            <h2 className="font-black">{zh ? "订单摘要" : "Resumo"}</h2>
            {items.map((i, idx) => <div key={idx} className="flex justify-between text-sm"><span className="line-clamp-2 pr-2">{i.qty}x {i.name}{i.variantName ? ` (${i.variantName})` : ""}</span><span>{brl((quote?.items?.[idx]?.unitPrice ?? i.price) * i.qty)}</span></div>)}
            <div className="flex gap-2 pt-2">
              <input value={coupon} onChange={e => setCoupon(e.target.value)} placeholder={zh ? "优惠券" : "Cupom"} className="border rounded-full px-4 py-2 flex-1 min-w-0 min-h-[44px] uppercase" />
              <button type="button" onClick={applyCoupon} className="shrink-0 min-h-[44px] bg-gray-900 text-white px-4 rounded-full text-sm font-bold">{zh ? "使用" : "Aplicar"}</button>
            </div>
            {couponMsg && <p className="text-xs text-gray-500">{couponMsg}</p>}
            <div className="flex gap-2">
              <input value={giftCode} onChange={e => setGiftCode(e.target.value)} placeholder={zh ? "礼品卡 GIFT-XXXX" : "Vale-presente GIFT-XXXX"} className="border rounded-full px-4 py-2 flex-1 min-w-0 min-h-[44px] uppercase" />
              <button type="button" onClick={applyGift} className="shrink-0 min-h-[44px] bg-gray-900 text-white px-4 rounded-full text-sm font-bold">{zh ? "使用" : "Aplicar"}</button>
            </div>
            {giftMsg && <p className="text-xs text-gray-500">{giftMsg}</p>}
            <div className="border-t pt-3 space-y-1 text-sm">
              <div className="flex justify-between"><span>{zh ? "小计" : "Subtotal"}</span><span>{brl(subtotal)}</span></div>
              <div className="flex justify-between"><span>{zh ? "运费" : "Frete"}</span><span>{freight === 0 ? (zh ? "免邮" : "Grátis") : brl(freight)}</span></div>
              {promoDiscount > 0 && <div className="flex justify-between text-green-700 font-bold"><span>✓ {zh ? "活动优惠" : "Promoção"}</span><span>-{brl(promoDiscount)}</span></div>}
              {appliedBenefit === "pix" && pixDiscount > 0 && <div className="flex justify-between text-green-700 font-bold"><span>✓ {zh ? `已用 Pix 优惠 -${formatPixDiscountPercent(pixDiscountPercent)}%` : `Desconto Pix -${formatPixDiscountPercent(pixDiscountPercent)}% aplicado`}</span><span>-{brl(pixDiscount)}</span></div>}
              {appliedBenefit === "coupon" && <div className="flex justify-between text-green-700 font-bold"><span>✓ {zh ? "已用优惠券" : "Cupom aplicado"} {coupon.toUpperCase()}</span><span>-{brl(appliedCoupon)}</span></div>}
              {couponRawShown > 0 && pixRaw > 0 && <p className="text-xs text-gray-500">{zh
                ? `优惠券（-${brl(couponRawShown)}）与 Pix 优惠（-${brl(pixRaw)}）不叠加，已自动使用较大的${appliedBenefit === "coupon" ? "优惠券" : " Pix 优惠"}${appliedBenefit === "pix" ? "，优惠券保留未核销" : ""}。`
                : `Cupom (-${brl(couponRawShown)}) e Pix (-${brl(pixRaw)}) não acumulam: aplicado automaticamente o maior (${appliedBenefit === "coupon" ? "cupom" : "Pix"})${appliedBenefit === "pix" ? "; o cupom fica guardado" : ""}.`}</p>}
              {draftDiscount > 0 && <div className="flex justify-between text-green-700"><span>{zh ? "草稿订单优惠" : "Desconto do pedido"}</span><span>-{brl(draftDiscount)}</span></div>}
              {giftUsed > 0 && <div className="flex justify-between text-green-700"><span>{zh ? "礼品卡抵扣" : "Vale-presente"}</span><span>-{brl(giftUsed)}</span></div>}
              {walletBal > 0 && <label className="flex justify-between items-center cursor-pointer"><span><input type="checkbox" checked={useWallet} onChange={e=>setUseWallet(e.target.checked)} /> {zh ? "钱包余额抵扣" : "Usar saldo da carteira"} ({brl(walletBal)})</span>{walletUsed>0 && <span className="text-green-700">-{brl(walletUsed)}</span>}</label>}
              <div className="flex justify-between text-lg font-black pt-2"><span>{zh ? "总计" : "Total"}</span><span>{brl(total)}</span></div>
              {method === "card" && inst > 1 && <p className="text-xs text-gray-400">{inst}x {brl(total / inst)} · total {brl(total)}</p>}
            </div>
            {quoteErr && <p className="text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-sm">{quoteErr}</p>}
            {quoteMsg && <p className="text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm">{quoteMsg}</p>}
            {!emailVerified && <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-sm text-amber-800">
              <p>{zh ? "邮箱尚未验证，不影响下单；建议验证以便接收订单通知。" : "E-mail ainda não confirmado — não impede a compra, mas confirme para receber avisos do pedido."}</p>
              <button type="button" disabled={verifyCooldown > 0}
                className="mt-1.5 font-black underline disabled:opacity-40"
                onClick={async () => { const r = await fetch("/api/auth/verify-email", { method: "POST" }); const d = await r.json().catch(() => ({}));
                  if (d.ok) { setVerifyCooldown(60); setVerifyMsg(zh ? "验证邮件已发送，请查收收件箱和垃圾箱，链接48小时有效" : "E-mail enviado, confira entrada e spam; link válido por 48h"); }
                  else { if (d.waitSeconds) setVerifyCooldown(d.waitSeconds); setVerifyMsg(d.error || "Erro"); } }}>
                {verifyCooldown > 0 ? `${zh ? "重发" : "Reenviar"} (${verifyCooldown}s)` : (zh ? "重发验证邮件" : "Reenviar e-mail de confirmação")}</button>
              {verifyMsg && <p className="mt-1 text-xs">{verifyMsg}</p>}
            </div>}
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <button disabled={loading || items.length === 0} className="w-full bg-brand text-white font-bold py-4 rounded-full disabled:opacity-50">
              {loading ? "..." : (zh ? "确认下单" : "Confirmar pedido")}
            </button>
            <p className="text-xs text-gray-400 text-center">🛡️ {zh ? "安全支付 · 签收后7天无理由退货，寄回运费商家承担（CDC）" : "Pagamento seguro · Devolução em 7 dias após a entrega, frete de retorno grátis (CDC)"}</p>
          </div>
        </aside>
      </form>
    </div>
  );
}

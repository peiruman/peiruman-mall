"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { getFavs, toggleFav, getRecent, FavItem } from "@/components/favorites";
import { Icon, AccountTopBar } from "@/components/AccountUI";
import { addToCart } from "@/components/cart";
import { brl, pixPrice } from "@/lib/utils";
import { usePixDiscountPercent } from "@/components/PixDiscountProvider";
import PasswordStrength from "@/components/PasswordStrength";

const STATUS_PT: Record<string, string> = {
  created: "Aguardando pagamento", paid: "Pago · preparando", shipped: "Enviado",
  delivered: "Entregue", cancelled: "Cancelado", refunded: "Reembolsado",
};
const STATUS_ZH: Record<string, string> = {
  created: "待付款", paid: "已付款·备货中", shipped: "已发货",
  delivered: "已签收", cancelled: "已取消", refunded: "已退款",
};

function NotificationsPanel({ zh }: { zh: boolean }) {
  const [list, setList] = useState<any[]>([]);
  const load = () => fetch("/api/account/notifications").then(r => r.json()).then(d => d.ok && setList(d.list)).catch(() => {});
  useEffect(() => { load(); }, []);
  const mark = async (body: any) => { await fetch("/api/account/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); load(); };
  if (!list.length) return <div className="py-10 text-center text-gray-400"><div className="flex justify-center text-neutral-300"><Icon name="bell" size={44} /></div>
    <p className="mt-3">{zh ? "暂无通知。付款、发货、签收、退款都会通知你。" : "Sem notificações. Pagamento, envio, entrega e reembolso aparecem aqui."}</p></div>;
  return <div className="space-y-2">
    {list.some(n => !n.read) && <button onClick={() => mark({ all: true })} className="text-sm font-bold text-brand">{zh ? "全部标为已读" : "Marcar todas como lidas"}</button>}
    {list.map(n => <a key={n.id} href={n.link || "/conta"} onClick={() => mark({ id: n.id })}
      className={`block border rounded-2xl p-4 bg-white ${n.read ? "opacity-70" : "border-red-300"}`}>
      <div className="flex items-center gap-2"><b className="flex-1">{zh ? n.titleZh : n.titlePt}</b>
        {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />}
        <span className="text-xs text-gray-400">{new Date(n.createdAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}</span></div>
      <p className="text-sm text-gray-600 mt-1">{n.bodyPt}</p></a>)}
  </div>;
}
function Favorites({ zh }: { zh: boolean }) {
  const pixDiscountPercent = usePixDiscountPercent();
  const [favs, setFavs] = useState<FavItem[]>([]);
  useEffect(() => { setFavs(getFavs()); }, []);
  if (!favs.length) return (
    <div className="py-10 text-center text-gray-400">
      <div className="flex justify-center text-neutral-300"><Icon name="heart" size={44} /></div>
      <p className="mt-3">{zh ? "还没有收藏，点产品上的爱心收藏。" : "Nenhum favorito ainda. Toque no coração de um produto."}</p>
      <Link href="/produtos" className="inline-block mt-4 bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "去逛产品" : "Ver produtos"}</Link>
    </div>);
  return (
    <div className="grid grid-cols-2 gap-3">
      {favs.map(f => (
        <div key={f.slug} className="border rounded-2xl overflow-hidden bg-white">
          <Link href={`/produto/${f.slug}`}>
            <img src={f.imageUrl} alt="" className="w-full aspect-[4/5] object-cover bg-cream" />
            <div className="p-3">
              <div className="text-xs line-clamp-2 min-h-[2rem]">{f.name}</div>
              <div className="font-black text-brand">{brl(pixPrice(f.price, pixDiscountPercent))}{pixDiscountPercent > 0 && <> <span className="text-[10px] text-green-700">Pix</span></>}</div>
            </div>
          </Link>
          <button onClick={() => { toggleFav(f); setFavs(getFavs()); }} className="w-full text-xs text-red-500 py-2 border-t">
            ✕ {zh ? "取消收藏" : "Remover"}</button>
        </div>))}
    </div>);
}

function MyOrders({ zh, filter, limit }: { zh: boolean; filter?: string; limit?: number }) {
  const [orders, setOrders] = useState<any[] | null>(null);
  const load = () => fetch("/api/account/orders", { cache: "no-store" }).then(r => r.json()).then(d => setOrders(d.orders || [])).catch(() => setOrders([]));
  useEffect(() => { load(); }, []);
  // 待付款订单轮询：Pix 付完自动刷新为已付款（服务端主动查 MP，不等 webhook）
  const hasPending = !!orders?.some((o: any) => o.canPay ?? o.status === "created");
  useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(load, 5000);
    const end = setTimeout(() => clearInterval(t), 30 * 60 * 1000);
    return () => { clearInterval(t); clearTimeout(end); };
  }, [hasPending]);
  if (orders === null) return <p className="py-8 text-center text-gray-400">{zh ? "加载中..." : "Carregando..."}</p>;
  let shown = !filter || filter === "all" ? orders : orders.filter((o: any) =>
    filter === "pendingPay" ? (o.canPay ?? o.status === "created") :
    filter === "toShip" ? o.status === "paid" :
    filter === "shipping" ? o.status === "shipped" :
    filter === "delivered" ? o.status === "delivered" : true);
  if (limit) shown = shown.slice(0, limit);
  if (!shown.length) return (
    <div className="py-10 text-center text-gray-400">
      <div className="flex justify-center text-neutral-300"><Icon name="box" size={44} /></div>
      <p className="mt-3">{zh ? "还没有订单。" : "Nenhum pedido ainda."}</p>
      <Link href="/produtos" className="inline-flex items-center min-h-[44px] mt-4 bg-black text-white font-bold px-6 rounded-xl">{zh ? "去购物" : "Comprar agora"}</Link>
    </div>);
  const actBtn = "inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-neutral-300 text-sm font-bold text-neutral-800 active:bg-neutral-100";
  const cancelOrder = async (o: any) => {
    const paid = o.status === "paid";
    if (!confirm(zh ? (paid ? "订单已付款未发货，取消后全额退款待商家审核，确认？" : "确认取消订单？")
                     : (paid ? "Pedido pago e não enviado: cancelamento gera reembolso após aprovação. Confirmar?" : "Cancelar o pedido?"))) return;
    const d = await (await fetch(`/api/account/orders/${o.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }) })).json().catch(() => ({}));
    if (d.ok) load(); else alert(d.error || "Erro");
  };
  const buyAgain = (o: any) => {
    o.items.forEach((i: any) => { if (i.productId && i.slug) addToCart({ productId: i.productId, slug: i.slug, name: i.name,
      price: i.unitPrice, qty: i.qty, color: i.color || undefined, size: i.size || undefined,
      imageUrl: i.imageUrl, variantId: i.variantId || undefined, variantName: i.variantName || undefined }); });
    location.href = "/carrinho";
  };
  return (
    <div className="space-y-3">
      {shown.map(o => {
        const discountTotal = (o.discount || 0) + (o.walletUsed || 0) + (o.giftCardUsed || 0);
        const refunded = o.refundAmount ?? (o.lastReturn?.refundedAt ? o.lastReturn.refundAmount : null);
        return (
        <div key={o.code} className="border border-neutral-200 rounded-2xl p-4 bg-white min-w-0 max-w-full">
          <Link href={`/conta/pedido/${o.code}`} className="block">
            <div className="flex justify-between items-start gap-2 min-w-0">
              <b className="break-all text-sm min-w-0">{o.code}</b>
              <span className="shrink-0 text-xs font-bold bg-neutral-100 text-neutral-800 rounded-full px-2.5 py-1">{o.expired ? (zh ? "待付款·已超时" : "Aguardando pagamento · expirado") : ((zh ? STATUS_ZH : STATUS_PT)[o.status] || o.status)}</span>
            </div>
            <div className="text-xs text-gray-400 mt-1">{new Date(o.createdAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")} · {String(o.method).toUpperCase()}</div>
          </Link>
          <div className="mt-3 space-y-2">
            {o.items.map((i: any, k: number) => {
              const thumb = <img src={i.imageUrl || "/images/placeholder.svg"} alt={i.name}
                className="w-14 h-[4.5rem] shrink-0 rounded-xl object-cover bg-cream border" loading="lazy" />;
              const label = `${i.qty}x ${i.name}${i.variantName ? ` (${i.variantName})` : ""}${i.color ? ` · ${i.color}` : ""}${i.size ? ` · ${i.size}` : ""}`;
              return (
                <div key={i.id || k} className="flex items-center gap-3 text-sm min-w-0">
                  {i.slug ? <Link href={`/produto/${i.slug}`} aria-label={i.name} className="shrink-0">{thumb}</Link> : thumb}
                  <span className="flex-1 min-w-0 text-gray-700">
                    {i.slug ? <Link href={`/produto/${i.slug}`} className="font-semibold line-clamp-2 hover:underline">{label}</Link> : <span className="line-clamp-2">{label}</span>}
                    <span className="block text-xs text-gray-400 mt-0.5">{brl(i.unitPrice)} / {zh ? "件" : "un"}</span>
                  </span>
                  <span className="font-bold whitespace-nowrap">{brl(i.unitPrice * i.qty)}</span>
                </div>);
            })}
          </div>
          {/* 金额明细：商品 / 运费 / 优惠 / 实付 / 实际退款 */}
          <dl className="mt-3 pt-3 border-t border-neutral-100 text-[13px] space-y-1 text-neutral-600">
            <div className="flex justify-between gap-3"><dt>{zh ? "商品金额" : "Produtos"}</dt><dd className="whitespace-nowrap">{brl(o.subtotal ?? o.total)}</dd></div>
            <div className="flex justify-between gap-3"><dt>{zh ? "运费" : "Frete"}</dt><dd className="whitespace-nowrap">{o.freight > 0 ? brl(o.freight) : (zh ? "免邮" : "Grátis")}</dd></div>
            {discountTotal > 0 && <div className="flex justify-between gap-3 text-green-700"><dt>{zh ? "优惠" : "Descontos"}</dt><dd className="whitespace-nowrap">-{brl(discountTotal)}</dd></div>}
            <div className="flex justify-between gap-3 text-neutral-900"><dt className="font-bold">{zh ? "实付金额" : "Total pago"}</dt><dd className="font-black whitespace-nowrap">{brl(o.total)}</dd></div>
            {refunded != null && refunded > 0 && <div className="flex justify-between gap-3 text-green-700"><dt className="font-bold">{zh ? "实际退款" : "Reembolsado"}</dt><dd className="font-black whitespace-nowrap">{brl(refunded)}</dd></div>}
          </dl>
          {o.deliveredAt && (() => { const dl = new Date(new Date(o.deliveredAt).getTime() + 7 * 864e5); const left = Math.ceil((dl.getTime() - Date.now()) / 864e5);
            return <div className={`text-xs font-bold mt-2 ${left >= 0 ? "text-green-700" : "text-gray-400"}`}>
              {zh ? `7天无理由退货截止 ${dl.toLocaleDateString("zh-CN")}${left >= 0 ? `（还剩 ${left} 天，运费商家承担）` : "（已过期）"}`
                  : `Devolução até ${dl.toLocaleDateString("pt-BR")}${left >= 0 ? ` (${left} dias, frete grátis)` : " (prazo encerrado)"}`}</div>; })()}
          {o.trackingCode && <div className="text-xs text-gray-500 mt-1 break-all">{zh ? "物流单号" : "Rastreio"}: {o.trackingCode} ({o.carrier || ""})</div>}
          {/* 按真实状态动态操作 */}
          <div className="flex flex-wrap gap-2 mt-3">
            {(o.canPay ?? o.status === "created") &&
              <Link href={`/conta/pedido/${o.code}`} className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-black text-white text-sm font-black">{zh ? "继续付款" : "Pagar agora"}</Link>}
            {["shipped", "delivered"].includes(o.status) && (o.trackingUrl
              ? <a href={o.trackingUrl} target="_blank" rel="noreferrer" className={actBtn}><Icon name="truck" size={17} />{zh ? "物流查询" : "Rastrear"}</a>
              : <Link href={`/conta/pedido/${o.code}`} className={actBtn}><Icon name="truck" size={17} />{zh ? "物流查询" : "Rastrear"}</Link>)}
            {["created", "paid"].includes(o.status) &&
              <button onClick={() => cancelOrder(o)} className={actBtn}>{zh ? "取消订单" : "Cancelar"}</button>}
            {o.status === "delivered" &&
              <Link href={`/conta/pedido/${o.code}`} className={actBtn}><Icon name="star" size={17} />{zh ? "去评价" : "Avaliar"}</Link>}
            {["paid", "shipped", "delivered"].includes(o.status) &&
              <Link href={`/conta/pedido/${o.code}`} className={actBtn}>{zh ? "申请退货" : "Devolver"}</Link>}
            {(o.status === "refunded" || o.lastReturn) &&
              <Link href={`/conta/pedido/${o.code}`} className={actBtn}><Icon name="refund" size={17} />{zh ? "退款详情" : "Reembolso"}</Link>}
            {["delivered", "cancelled", "refunded"].includes(o.status) &&
              <button onClick={() => buyAgain(o)} className={actBtn}>{zh ? "再次购买" : "Comprar de novo"}</button>}
            <Link href={`/conta/pedido/${o.code}`} className={actBtn}>{zh ? "订单详情" : "Detalhes"}</Link>
            {["cancelled", "refunded"].includes(o.status) && <button className={`${actBtn} border-red-200 text-red-600`} onClick={async () => {
              if (!confirm(zh ? "删除这条订单记录？仅在你的订单列表隐藏，后台交易记录保留。" : "Excluir da sua lista? O registro da loja é mantido.")) return;
              const r = await fetch("/api/account/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: o.code }) });
              const d = await r.json().catch(() => ({}));
              if (d.ok) setOrders((prev: any) => (prev || []).filter((x: any) => x.code !== o.code));
              else alert(d.error || "Erro");
            }}><Icon name="trash" size={16} />{zh ? "删除记录" : "Excluir"}</button>}
          </div>
        </div>); })}
    </div>);
}

function AddressBook({ zh }: { zh: boolean }) {
  const [addr, setAddr] = useState<any>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { try { setAddr(JSON.parse(localStorage.getItem("pm_address") || "null")); } catch {} }, []);
  if (!addr) return <p className="py-8 text-center text-gray-400">{zh ? "暂无保存地址，下单后自动保存。" : "Nenhum endereço salvo. Ele é salvo após a primeira compra."}</p>;
  return (
    <div className="border rounded-2xl p-5 text-sm space-y-1">
      <div className="font-black">{addr.name}</div>
      <div>{addr.street}, {addr.number}{addr.complement ? ` - ${addr.complement}` : ""}</div>
      <div>{addr.district} · {addr.city}/{addr.uf} · CEP {addr.cep}</div>
      <div className="text-gray-500">{addr.email} {addr.phone && `· ${addr.phone}`}</div>
      <button onClick={() => { localStorage.removeItem("pm_address"); setAddr(null); setMsg(zh ? "已删除" : "Removido"); }}
        className="mt-3 text-red-500 font-bold">{zh ? "删除地址" : "Excluir endereço"}</button>
      {msg && <span className="ml-2 text-green-700">{msg}</span>}
    </div>);
}

function ChangePassword({ zh }: { zh: boolean }) {
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [msg, setMsg] = useState("");
  const submit = async (e: any) => {
    e.preventDefault();
    const r = await fetch("/api/auth/change-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: cur, newPassword: next }) });
    const d = await r.json().catch(() => ({}));
    setMsg(d.ok ? (zh ? "密码已修改，请重新登录。" : "Senha alterada. Faça login novamente.") : (d.error || "Erro"));
  };
  const input = "w-full border rounded-xl px-4 py-3";
  return (
    <form onSubmit={submit} className="space-y-3 max-w-sm">
      <input type="password" required className={input} placeholder={zh ? "当前密码" : "Senha atual"} value={cur} onChange={e => setCur(e.target.value)} />
      <input type="password" required className={input} placeholder={zh ? "新密码（至少8位，含字母+数字）" : "Nova senha (mín. 8, letras e números)"} value={next} onChange={e => setNext(e.target.value)} />
      <PasswordStrength value={next} zh={zh} />
      {msg && <p className="text-sm text-gray-600">{msg}</p>}
      <button className="bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "修改密码" : "Alterar senha"}</button>
    </form>);
}


function DataPrivacyPanel({ zh, user }: any) {
  const [open, setOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const isCustomer = !user?.role || user.role === "customer";
  const submit = async (e: any) => {
    e.preventDefault(); setMsg(""); setOk(false);
    if (!agree) { setMsg(zh ? "请先勾选确认已了解注销后果。" : "Confirme que entendeu as consequências."); return; }
    // 二次确认
    if (!confirm(zh ? "确定要申请注销账号吗？提交后商家审核处理，钱包余额与未完结订单需先结清。"
      : "Tem certeza? A loja analisará a solicitação; saldo da carteira e pedidos em aberto precisam ser concluídos antes.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/account/delete-request", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, reason }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) { setOk(true); setMsg(d.message || (zh ? "注销申请已提交。" : "Solicitação enviada.")); setPassword(""); }
      else setMsg(d.error || "Erro");
    } catch { setMsg(zh ? "网络错误，请重试。" : "Erro de rede. Tente novamente."); }
    setBusy(false);
  };
  const input = "w-full border rounded-xl px-4 py-3 bg-white";
  return (
    <div className="space-y-4 max-w-lg mt-6">
      <section className="border rounded-3xl p-5">
        <b className="inline-flex items-center gap-2"><Icon name="download" size={18} /> {zh ? "导出我的数据" : "Exportar meus dados"}</b>
        <p className="text-sm text-gray-500 mt-1">{zh
          ? "下载你的资料、订单、退货与钱包流水（JSON 文件，LGPD 数据权利）。"
          : "Baixe seus dados, pedidos, devoluções e movimentações da carteira (arquivo JSON, direito LGPD)."}</p>
        <a href="/api/account/export" download
          className="inline-block mt-3 border-2 border-black font-black px-6 py-2.5 rounded-full text-sm hover:bg-black hover:text-white transition">
          {zh ? "导出我的数据" : "Exportar meus dados"}</a>
      </section>
      <section className="border border-red-200 rounded-3xl p-5 bg-red-50/50">
        <b className="text-red-700 inline-flex items-center gap-2"><Icon name="alert" size={18} /> {zh ? "申请注销账号" : "Solicitar exclusão da conta"}</b>
        {!isCustomer ? (
          <p className="text-sm text-gray-600 mt-1">{user.role === "agent"
            ? (zh ? "代理账号涉及佣金与店铺，不能在此注销，请联系商家处理。" : "Conta de revendedor envolve comissões e loja; fale com a loja para encerrar.")
            : (zh ? "管理员账号不能在此注销，请在商家后台处理。" : "Conta de administrador não pode ser excluída por aqui.")}</p>
        ) : !open ? (
          <>
            <p className="text-sm text-gray-500 mt-1">{zh
              ? "注销后将无法登录、查看订单与钱包余额；订单/发票等依法须留存的数据按法定期限保留。"
              : "Após a exclusão você não acessa pedidos nem saldo. Dados exigidos por lei (pedidos/notas) são guardados pelo prazo legal."}</p>
            <button onClick={() => setOpen(true)}
              className="mt-3 border-2 border-red-500 text-red-600 font-black px-6 py-2.5 rounded-full text-sm hover:bg-red-500 hover:text-white transition">
              {zh ? "申请注销账号" : "Solicitar exclusão"}</button>
          </>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-3">
            <p className="text-sm text-gray-600">{zh
              ? "提交前请确认：钱包余额已提现或用完、没有未完结订单/退货。商家审核后处理并邮件通知你；如需撤销请联系客服。"
              : "Antes de enviar: saque/use o saldo da carteira e conclua pedidos/devoluções em aberto. A loja analisará e confirmará por e-mail."}</p>
            <input className={input} placeholder={zh ? "注销原因（选填）" : "Motivo (opcional)"} value={reason} onChange={e => setReason(e.target.value)} />
            <input type="password" required autoComplete="current-password" className={input}
              placeholder={zh ? "输入登录密码确认身份" : "Sua senha para confirmar"} value={password} onChange={e => setPassword(e.target.value)} />
            <label className="flex gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-1 shrink-0" />
              <span>{zh ? "我已了解：注销后无法登录与查看订单/余额，依法留存数据除外。"
                : "Entendo que perderei o acesso a pedidos e saldo, exceto dados guardados por lei."}</span>
            </label>
            {msg && <p className={`text-sm font-bold ${ok ? "text-green-700" : "text-red-600"}`}>{msg}</p>}
            <div className="flex gap-2 flex-wrap">
              <button disabled={busy} className="bg-red-600 text-white font-black px-6 py-2.5 rounded-full text-sm disabled:opacity-50">
                {busy ? (zh ? "提交中..." : "Enviando...") : (zh ? "确认提交注销申请" : "Confirmar exclusão")}</button>
              <button type="button" onClick={() => { setOpen(false); setMsg(""); }}
                className="border font-bold px-6 py-2.5 rounded-full text-sm">{zh ? "取消" : "Cancelar"}</button>
            </div>
          </form>
        )}
      </section>
    </div>);
}

const RET_ZH: Record<string,string> = { requested:"待审核", approved:"审核通过·待寄回", rejected:"已驳回", returning:"寄回中", received:"商家已收到", qc_passed:"质检通过", qc_failed:"质检未通过", refunded:"退款完成" };
const RET_PT: Record<string,string> = { requested:"Em análise", approved:"Aprovada · enviar de volta", rejected:"Recusada", returning:"A caminho", received:"Recebida pela loja", qc_passed:"Inspeção aprovada", qc_failed:"Inspeção reprovada", refunded:"Reembolso concluído" };
const RET_ONLY_ZH: Record<string,string> = { requested:"待审核", approved:"审核通过·待退款", returning:"审核通过·待退款", received:"审核通过·待退款", qc_passed:"审核通过·待退款", qc_failed:"审核通过·待退款", rejected:"已驳回", refunded:"退款完成", cancelled:"已撤销" };
const RET_ONLY_PT: Record<string,string> = { requested:"Em análise", approved:"Aprovado · aguardando reembolso", returning:"Aprovado · aguardando reembolso", received:"Aprovado · aguardando reembolso", qc_passed:"Aprovado · aguardando reembolso", qc_failed:"Aprovado · aguardando reembolso", rejected:"Recusado", refunded:"Reembolso concluído", cancelled:"Cancelado" };
function Empty({ icon, text, zh }: any) {
  return <div className="py-10 text-center text-gray-400"><div className="flex justify-center text-neutral-300"><Icon name={icon} size={44} /></div><p className="mt-3">{text}</p>
    <Link href="/produtos" className="inline-block mt-4 bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "去购物" : "Comprar agora"}</Link></div>;
}
function CouponsPanel({ zh, data }: any) {
  const [copied, setCopied] = useState("");
  if (!data?.coupons?.length) return <Empty icon="coupon" zh={zh} text={zh ? "暂无可用优惠券，大促时这里会出现。" : "Nenhum cupom disponível no momento."} />;
  return <div className="grid sm:grid-cols-2 gap-3">{data.coupons.map((c: any) => (
    <div key={c.code} className="border-2 border-dashed border-brand/40 rounded-2xl p-4 bg-cream/60">
      <div className="font-black text-2xl text-brand">{c.type === "percent" ? `-${c.value}%` : brl(c.value)}</div>
      <div className="text-xs text-gray-500 mt-1">{c.minOrder > 0 ? (zh ? `满 ${brl(c.minOrder)} 可用` : `Acima de ${brl(c.minOrder)}`) : (zh ? "无门槛" : "Sem valor mínimo")}
        {c.expiresAt && ` · ${zh ? "有效期至" : "Válido até"} ${new Date(c.expiresAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}`}</div>
      <div className="flex items-center gap-2 mt-3"><code className="bg-white border rounded-lg px-3 py-1.5 font-black tracking-wider">{c.code}</code>
        <button onClick={() => { navigator.clipboard?.writeText(c.code); setCopied(c.code); }} className="text-sm font-bold text-brand">
          {copied === c.code ? (zh ? "已复制 ✓" : "Copiado ✓") : (zh ? "复制" : "Copiar")}</button></div>
      <p className="text-[11px] text-gray-400 mt-2">{zh ? "结账时填入；与 Pix 优惠不叠加，取优惠大的。" : "Use no checkout; não acumula com o desconto Pix."}</p>
    </div>))}</div>;
}
const WD_ZH: Record<string,string> = { pending:"待审核", approved:"已批准·待打款", paid:"已打款到 Pix", rejected:"已驳回·余额已退回", cancelled:"已取消·余额已退回" };
const WD_PT: Record<string,string> = { pending:"Em análise", approved:"Aprovado · aguardando pagamento", paid:"Pago via Pix", rejected:"Recusado · saldo devolvido", cancelled:"Cancelado · saldo devolvido" };
const TX_ZH: Record<string,string> = { return_refund:"退货退款入账", checkout_deduct:"结账抵扣", withdrawal_hold:"提现冻结扣减", withdrawal_refund:"提现退回余额" };
const TX_PT: Record<string,string> = { return_refund:"Reembolso de devolução", checkout_deduct:"Abatimento no checkout", withdrawal_hold:"Saque solicitado (valor reservado)", withdrawal_refund:"Saque devolvido ao saldo" };
function WalletPanel({ zh, data }: any) {
  const w = data?.wallet || { balance: 0, txs: [], withdrawals: [] };
  const [form, setForm] = useState({ amount: "", pixKeyType: w.documentType || "cpf", pixKey: "", holderDocument: "" });
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const input = "w-full border rounded-xl px-4 py-3";
  const submit = async (e: any) => { e.preventDefault(); setBusy(true); setMsg("");
    const r = await fetch("/api/account/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const d = await r.json().catch(() => ({})); setBusy(false);
    if (d.ok) { setMsg(zh ? "提现申请已提交，金额已冻结，商家审核后打款到你的 Pix ✓" : "Saque solicitado! O valor foi reservado e será pago via Pix após aprovação ✓");
      setTimeout(() => location.reload(), 1200); }
    else setMsg(d.error || "Erro"); };
  const cancel = async (id: string) => {
    if (!confirm(zh ? "取消这笔提现？金额将退回钱包余额。" : "Cancelar este saque? O valor volta ao saldo.")) return;
    const r = await fetch("/api/account/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", id }) });
    const d = await r.json().catch(() => ({}));
    if (d.ok) location.reload(); else setMsg(d.error || "Erro"); };
  return <div>
    <div className="bg-black text-white rounded-3xl p-6"><div className="text-sm text-gray-300">{zh ? "钱包余额" : "Saldo da carteira"}</div>
      <div className="text-4xl font-black mt-2">{brl(w.balance)}</div>
      <p className="text-xs text-gray-400 mt-2">{zh ? "退货退款可退到钱包：结账抵扣，或提现到你本人的 Pix 账户（银行卡）。" : "Reembolsos na carteira: abata no checkout ou saque para sua conta Pix."}</p></div>

    <form onSubmit={submit} className="border-2 border-brand/30 rounded-3xl p-5 mt-5 space-y-3">
      <b>{zh ? "提现到我的 Pix / 银行卡" : "Sacar para meu Pix"}</b>
      {!w.hasDocument && <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
        {zh ? "提现前请先在「个人信息」绑定 CPF/CNPJ，收款人必须与账户本人一致。" : "Vincule seu CPF/CNPJ em Informações pessoais antes de sacar. O recebedor deve ser você."}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm">{zh ? "提现金额 (R$)" : "Valor (R$)"}
          <input required type="number" step="0.01" min="0.01" max={w.balance || undefined} className={`${input} mt-1`}
            placeholder={zh ? `最多 ${brl(w.balance)}` : `Até ${brl(w.balance)}`} value={form.amount}
            onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
        <label className="text-sm">{zh ? "Pix 密钥类型" : "Tipo de chave Pix"}
          <select className={`${input} mt-1`} value={form.pixKeyType} onChange={e => setForm({ ...form, pixKeyType: e.target.value })}>
            <option value="cpf">CPF</option><option value="cnpj">CNPJ</option>
            <option value="email">{zh ? "邮箱" : "E-mail"}</option>
            <option value="phone">{zh ? "手机" : "Telefone"}</option>
            <option value="random">{zh ? "随机密钥" : "Chave aleatória"}</option>
          </select></label>
      </div>
      <label className="text-sm block">{zh ? "Pix 密钥" : "Chave Pix"}
        <input required className={`${input} mt-1`} value={form.pixKey} onChange={e => setForm({ ...form, pixKey: e.target.value })}
          placeholder={form.pixKeyType === "cpf" ? "000.000.000-00" : form.pixKeyType === "cnpj" ? "00.000.000/0001-00"
            : form.pixKeyType === "email" ? "voce@email.com" : form.pixKeyType === "phone" ? "(11) 99999-9999" : "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"} /></label>
      <label className="text-sm block">{zh ? "收款人 CPF/CNPJ（须与账户绑定的本人证件一致）" : "CPF/CNPJ do recebedor (deve ser o mesmo da conta)"}
        <input required inputMode="numeric" className={`${input} mt-1`} value={form.holderDocument}
          onChange={e => setForm({ ...form, holderDocument: e.target.value })} placeholder="000.000.000-00" /></label>
      <p className="text-xs text-gray-500">{zh
        ? "防欺诈：只能提现到本人名下 Pix。CPF/CNPJ 型密钥必须与账户绑定证件一致；邮箱/手机/随机密钥打款时商家会核对收款人姓名与 CPF/CNPJ，不一致将驳回并退回余额。申请后金额冻结，商家审核通过后打款。"
        : "Antifraude: saque somente para Pix em seu nome. Chave CPF/CNPJ deve ser a vinculada à conta; nas demais, conferimos nome e CPF/CNPJ do recebedor antes de pagar. O valor fica reservado até a aprovação."}</p>
      {msg && <p className="text-sm font-bold">{msg}</p>}
      <button disabled={busy || !(w.balance > 0)} className="bg-brand text-white font-black px-8 py-3 rounded-full disabled:opacity-40">
        {busy ? (zh ? "提交中..." : "Enviando...") : (zh ? "申请提现" : "Solicitar saque")}</button>
    </form>

    {!!w.withdrawals?.length && <><h3 className="font-black mt-6 mb-3">{zh ? "提现记录" : "Meus saques"}</h3>
      <div className="space-y-2">{w.withdrawals.map((x: any) => (
        <div key={x.id} className="border rounded-2xl px-4 py-3 text-sm">
          <div className="flex justify-between flex-wrap gap-2"><b>{brl(x.amount)}</b>
            <span className="text-xs font-bold bg-cream text-brand rounded-full px-3 py-1">{(zh ? WD_ZH : WD_PT)[x.status] || x.status}</span></div>
          <div className="text-xs text-gray-400 mt-1">Pix ({x.pixKeyType}): {x.pixKey} · {new Date(x.createdAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}
            {x.paidAt && ` · ${zh ? "打款" : "Pago"} ${new Date(x.paidAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}`}</div>
          {x.rejectReason && <div className="text-xs text-red-500 mt-1">{zh ? "驳回原因" : "Motivo"}: {x.rejectReason}</div>}
          {x.status === "pending" && <button onClick={() => cancel(x.id)} className="text-red-500 font-bold text-xs mt-2">
            {zh ? "取消提现（退回余额）" : "Cancelar saque (devolve ao saldo)"}</button>}
        </div>))}</div></>}

    <h3 className="font-black mt-6 mb-3">{zh ? "流水记录" : "Movimentações"}</h3>
    {!w.txs.length ? <p className="text-gray-400 text-sm py-4">{zh ? "暂无流水。" : "Nenhuma movimentação."}</p> :
    <div className="divide-y border rounded-2xl">{w.txs.map((t: any, i: number) => (
      <div key={i} className="flex justify-between px-4 py-3 text-sm"><div>
        <div className="font-bold">{(zh ? TX_ZH : TX_PT)[t.type] || t.type}</div>
        <div className="text-xs text-gray-400">{new Date(t.createdAt).toLocaleString(zh ? "zh-CN" : "pt-BR")}{t.ref ? ` · ${t.ref}` : ""}</div></div>
        <b className={t.amount >= 0 ? "text-green-700" : "text-red-500"}>{t.amount >= 0 ? "+" : ""}{brl(t.amount)}</b></div>))}</div>}
  </div>;
}
function ReturnsPanel({ zh, data }: any) {
  if (!data?.returns?.length) return <Empty icon="refund" zh={zh} text={zh ? "暂无退货退款。签收后7天内可在订单详情申请，寄回运费商家承担。" : "Nenhuma devolução. Você tem 7 dias após a entrega; o frete de retorno é por nossa conta."} />;
  return <div className="space-y-3">{data.returns.map((r: any) => (
    <Link key={r.code} href={`/conta/pedido/${r.orderCode}`} className="block border rounded-2xl p-4 hover:border-brand">
      <div className="flex justify-between flex-wrap gap-2"><b>{r.code}</b>
        <span className="text-xs font-bold bg-cream text-brand rounded-full px-3 py-1">{(r.returnType === "refund_only" ? (zh ? RET_ONLY_ZH : RET_ONLY_PT) : (zh ? RET_ZH : RET_PT))[r.status] || r.status}</span></div>
      <div className="text-xs text-gray-400 mt-1">{zh ? "订单" : "Pedido"} {r.orderCode} · {new Date(r.createdAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}</div>
      <div className="flex justify-between mt-2 text-sm"><span>{r.returnType === "refund_only" ? (zh ? "仅退款" : "Só reembolso") : (zh ? "退货退款" : "Devolução + reembolso")}
        · {r.refundMethod === "wallet" ? (zh ? "退钱包" : "Carteira") : (zh ? "原路退款" : "Forma original")}</span>
        <b className="text-brand">{brl(r.refundAmount)}</b></div>
      <div className="text-sm font-bold text-brand mt-2">{r.returnType === "refund_only" ? (zh ? "查看退款进度 →" : "Ver andamento do reembolso →") : (zh ? "查看进度/填寄回单号 →" : "Ver andamento / informar rastreio →")}</div>
    </Link>))}</div>;
}
function ReviewsPanel({ zh, data, goOrders }: any) {
  return <div>
    {data?.toReview > 0 && <button onClick={goOrders} className="w-full text-left bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm font-bold mb-4">
      {zh ? `你有 ${data.toReview} 笔已签收订单待评价，点击去订单详情评价 →` : `Você tem ${data.toReview} pedido(s) entregue(s) para avaliar →`}</button>}
    {!data?.reviews?.length ? <Empty icon="star" zh={zh} text={zh ? "还没有评价。签收后在订单详情里写评价。" : "Nenhuma avaliação ainda. Avalie pelo detalhe do pedido após a entrega."} /> :
    <div className="space-y-3">{data.reviews.map((r: any) => (
      <div key={r.id} className="border rounded-2xl p-4 flex gap-3">
        <Link href={`/produto/${r.product.slug}`}><img src={r.product.imageUrl} alt="" className="w-16 h-20 object-cover rounded-xl bg-cream" /></Link>
        <div className="text-sm min-w-0"><div className="font-bold line-clamp-1">{r.product.name}</div>
          <div className="text-amber-500">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</div>
          <p className="text-gray-600 mt-1">{r.comment}</p>
          {r.reply && <p className="mt-2 bg-cream rounded-xl px-3 py-2 text-xs"><b>PEIRUMAN:</b> {r.reply}</p>}
          <div className="text-xs text-gray-400 mt-1">{new Date(r.createdAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")} · {r.orderCode}</div></div>
      </div>))}</div>}
  </div>;
}
function ProfilePanel({ zh, user }: any) {
  const [form, setForm] = useState({ document: "", phone: user.phone || "" });
  const [msg, setMsg] = useState("");
  const doc = user.document ? String(user.document) : "";
  const masked = doc.length === 11 ? `***.${doc.slice(3, 6)}.${doc.slice(6, 9)}-**` : doc.length === 14 ? `**.***.***/${doc.slice(8, 12)}-**` : doc;
  const input = "w-full border rounded-xl px-4 py-3";
  return <div className="space-y-4 max-w-lg">
    <div className="border rounded-2xl divide-y text-sm">
      {[[zh ? "姓名" : "Nome", user.name], ["E-mail", `${user.email}${user.emailVerified ? " ✓" : (zh ? "（未验证）" : " (não confirmado)")}`],
        ["WhatsApp", user.phone || "—"], [user.documentType === "cnpj" ? "CNPJ" : "CPF", masked || (zh ? "未绑定" : "Não vinculado")],
        [zh ? "账户类型" : "Tipo de conta", user.role === "agent" ? (zh ? "代理" : "Revendedor") : user.role === "admin" ? (zh ? "商家" : "Loja") : (zh ? "顾客" : "Cliente")]]
        .map(([k, v]: any) => <div key={k} className="flex justify-between gap-4 px-4 py-3"><span className="text-gray-400">{k}</span><b className="text-right break-all">{v}</b></div>)}
    </div>
    <form className="border rounded-2xl p-4 space-y-3" onSubmit={async (e: any) => { e.preventDefault();
      const r = await fetch("/api/account/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const d = await r.json().catch(() => ({})); setMsg(d.ok ? (zh ? "已保存 ✓" : "Salvo ✓") : (d.error || "Erro")); if (d.ok) setTimeout(() => location.reload(), 800); }}>
      <b className="text-sm">{zh ? "更新手机" : "Atualizar WhatsApp"}{!user.document && (zh ? " / 绑定 CPF" : " / vincular CPF")}</b>
      {!user.document && <input inputMode="numeric" className={input} placeholder="CPF · 000.000.000-00" value={form.document} onChange={e => setForm({ ...form, document: e.target.value })} />}
      <input inputMode="tel" className={input} placeholder="WhatsApp · (11) 99999-9999" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
      {msg && <p className="text-sm text-gray-600">{msg}</p>}
      <button className="bg-brand text-white font-bold px-6 py-2.5 rounded-full text-sm">{zh ? "保存" : "Salvar"}</button>
      <p className="text-[11px] text-gray-400">{zh ? "CPF 一证一号，绑定后更换需联系客服。邮箱更换也请联系客服。" : "CPF único por conta; para trocar CPF ou e-mail, fale com o suporte."}</p>
    </form>
  </div>;
}
function HelpPanel({ zh }: any) {
  const items = [
    ["headset", zh ? "在线客服" : "Atendimento", zh ? "订单、退货、物流问题找客服" : "Pedidos, devoluções e entregas", "/atendimento"],
    ["help", "FAQ", zh ? "付款、退货、代理常见问题" : "Pagamento, devolução e revenda", "/faq"],
    ["box", zh ? "查订单" : "Rastrear pedido", zh ? "用订单号+邮箱查询" : "Com número do pedido + e-mail", "/pedido"],
    ["refund", zh ? "退换货政策" : "Trocas e devoluções", zh ? "签收7天无理由，运费商家承担" : "7 dias após a entrega, frete por nossa conta", "/politicas/trocas"],
    ["store", zh ? "关于 PEIRUMAN" : "Sobre a PEIRUMAN", zh ? "品牌与公司信息" : "Marca e empresa", "/sobre"],
  ];
  return <div className="grid sm:grid-cols-2 gap-3">{items.map(([icon, t, d, href]: any) => (
    <Link key={href} href={href} className="border rounded-2xl p-4 hover:border-brand flex gap-3">
      <Icon name={icon} size={24} className="text-neutral-700" /><span><b className="block">{t}</b><span className="text-xs text-gray-500">{d}</span></span></Link>))}</div>;
}

function RecentPanel({ zh }: { zh: boolean }) {
  const pixDiscountPercent = usePixDiscountPercent();
  const [items, setItems] = useState<FavItem[]>([]);
  useEffect(() => { setItems(getRecent()); }, []);
  if (!items.length) return <Empty icon="clock" zh={zh} text={zh ? "暂无浏览记录，看过的产品会出现在这里。" : "Nenhum produto visto ainda."} />;
  return <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{items.map(f => (
    <Link key={f.slug} href={`/produto/${f.slug}`} className="border border-neutral-200 rounded-2xl overflow-hidden bg-white min-w-0">
      <img src={f.imageUrl} alt="" className="w-full aspect-[4/5] object-cover bg-cream" />
      <div className="p-3"><div className="text-xs line-clamp-2 min-h-[2rem]">{f.name}</div>
        <div className="font-black">{brl(pixPrice(f.price, pixDiscountPercent))}{pixDiscountPercent > 0 && <span className="text-[10px] text-green-700"> Pix</span>}</div></div>
    </Link>))}</div>;
}
function InvoicesPanel({ zh, data }: any) {
  const [copied, setCopied] = useState("");
  if (!data?.invoices?.length) return <Empty icon="invoice" zh={zh}
    text={zh ? "暂无电子发票。订单开具 NF-e 后会出现在这里。" : "Nenhuma NF-e ainda. Ela aparece aqui após a emissão do pedido."} />;
  return <div className="space-y-3">{data.invoices.map((i: any) => (
    <div key={i.orderCode + (i.number || "")} className="border border-neutral-200 rounded-2xl p-4 bg-white min-w-0">
      <div className="flex justify-between items-start gap-2">
        <b className="inline-flex items-center gap-2 min-w-0"><Icon name="invoice" size={18} />NF-e {i.number || "—"}{i.demo && <span className="text-[11px] font-bold bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">{zh ? "演示" : "Demo"}</span>}</b>
        <b className="whitespace-nowrap">{brl(i.amount)}</b>
      </div>
      <div className="text-xs text-gray-400 mt-1">{zh ? "订单" : "Pedido"} {i.orderCode}
        {i.issuedAt && ` · ${new Date(i.issuedAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR")}`}</div>
      {i.accessKey && <div className="flex items-center gap-2 mt-2 min-w-0">
        <code className="flex-1 min-w-0 truncate bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[11px]">{i.accessKey}</code>
        <button onClick={() => { navigator.clipboard?.writeText(i.accessKey); setCopied(i.accessKey); }}
          className="shrink-0 min-h-[44px] px-3 text-sm font-bold">{copied === i.accessKey ? (zh ? "已复制" : "Copiado") : (zh ? "复制密钥" : "Copiar chave")}</button>
      </div>}
      <Link href={`/conta/pedido/${i.orderCode}`} className="inline-flex items-center min-h-[44px] text-sm font-bold mt-1">{zh ? "查看订单 →" : "Ver pedido →"}</Link>
    </div>))}</div>;
}
function LanguagePanel({ zh }: { zh: boolean }) {
  const switchLang = (l: string) => { document.cookie = `pm_lang=${l};path=/;max-age=${86400 * 365}`;
    try { localStorage.setItem("pm_lang", l); } catch {} location.reload(); };
  return <div className="border border-neutral-200 rounded-2xl p-4 bg-white">
    <b className="inline-flex items-center gap-2"><Icon name="globe" size={18} />{zh ? "语言设置" : "Idioma"}</b>
    <div className="grid grid-cols-2 gap-2 mt-3">
      <button onClick={() => switchLang("pt")} className={`min-h-[48px] rounded-xl border font-black ${!zh ? "bg-black text-white border-black" : "border-neutral-300"}`}>Português</button>
      <button onClick={() => switchLang("zh")} className={`min-h-[48px] rounded-xl border font-black ${zh ? "bg-black text-white border-black" : "border-neutral-300"}`}>中文</button>
    </div>
  </div>;
}

function Captcha({ zh, value, onChange }: { zh: boolean; value: any; onChange: (v: any) => void }) {
  const load = () => fetch("/api/auth/captcha").then(r => r.json()).then(d => onChange({ token: d.token, question: d.question, answer: "" })).catch(() => {});
  useEffect(() => { load(); }, []);
  return (
    <div className="flex items-center gap-2">
      <span className="border rounded-xl px-4 py-3 font-black bg-cream whitespace-nowrap">{value.question || "..."}</span>
      <input required inputMode="numeric" className="w-full border rounded-xl px-4 py-3" placeholder={zh ? "算出答案（人机验证）" : "Resolva (verificação)"}
        value={value.answer || ""} onChange={e => onChange({ ...value, answer: e.target.value })} />
      <button type="button" onClick={load} className="border rounded-xl px-3 py-3 font-bold" title={zh ? "换一题" : "Nova pergunta"}>↻</button>
    </div>);
}
function ContaInner() {
  const params = useSearchParams();
  const zh = typeof document !== "undefined" && document.cookie.includes("pm_lang=zh");
  const [tab, setTab] = useState(params.get("tab") || "login");
  const [role, setRole] = useState(params.get("role") || "customer");
  const [form, setForm] = useState<any>({ name: "", email: "", password: "", phone: "", website: "", storeName: "", slug: "", pixKey: "", document: "", documentType: "cpf", identityImageData: "", identityImageName: "", inviteCode: params.get("invite") || "" });
  const [captcha, setCaptcha] = useState<any>({ token: "", question: "", answer: "" });
  const [formStartedAt] = useState(() => Date.now());
  const [verifyMsg, setVerifyMsg] = useState(""); const [verifyCooldown, setVerifyCooldown] = useState(0);
  useEffect(() => { if (verifyCooldown <= 0) return; const t = setInterval(() => setVerifyCooldown(c => Math.max(0, c - 1)), 1000); return () => clearInterval(t); }, [verifyCooldown > 0]); const [profile, setProfile] = useState<any>({ document: "", phone: "" });
  const [upgrade, setUpgrade] = useState<any>({ storeName: "", slug: "", document: "", documentType: "cpf" });
  const [upgradeMsg, setUpgradeMsg] = useState(""); const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [user, setUser] = useState<any>(null); const [msg, setMsg] = useState("");
  const [needTotp, setNeedTotp] = useState(false); const [totpCode, setTotpCode] = useState("");
  const [dashTab, setDashTab] = useState(["favoritos", "pedidos", "notificacoes", "carteira", "cupons", "endereco", "devolucoes", "avaliacoes", "perfil", "senha", "ajuda", "historico", "notas", "config"].includes(params.get("tab") || "") ? params.get("tab")! : "overview");
  const [orderFilter, setOrderFilter] = useState(params.get("filter") || "all");
  const [summary, setSummary] = useState<any>(null); const [favCount, setFavCount] = useState(0);
  useEffect(() => { if (user) { fetch("/api/account/summary").then(r => r.json()).then(d => d.ok && setSummary(d)).catch(() => {}); setFavCount(getFavs().length); } }, [user]);
  const nextRaw = params.get("next") || "";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "";
  useEffect(() => { fetch("/api/auth/me").then(r => r.json()).then(d => setUser(d.user)); }, []);
  const submit = async (e: any) => {
    e.preventDefault(); setMsg("");
    const res = await fetch(`/api/auth/${tab === "login" ? "login" : "register"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, role, captchaToken: captcha.token, captchaAnswer: captcha.answer, formStartedAt, ...(tab === "login" && totpCode ? { totp: totpCode } : {}) }) });
    const data = await res.json();
    if (!data.ok && data.code === "CAPTCHA") fetch("/api/auth/captcha").then(r => r.json()).then(d => setCaptcha({ token: d.token, question: d.question, answer: "" })).catch(() => {});
    // 双重验证：密码正确但账号启用了TOTP时后端返回 needTotp，显示验证码输入后再次提交（邮箱/密码保留）
    if (data.needTotp) { setNeedTotp(true); setMsg(data.error || (zh ? "请输入验证器App的6位验证码" : "Digite o código de 6 dígitos do autenticador")); return; }
    if (data.ok) location.href = (next && !data.mustChangePassword) ? next : (data.redirect || next || "/"); else setMsg(data.error || "Erro");
  };
  if (user) {
    const c = summary?.counts || { pendingPay: 0, toShip: 0, shipping: 0, delivered: 0, total: 0 };
    const activeReturns = (summary?.returns || []).filter((r: any) => !["refunded", "rejected"].includes(r.status)).length;
    const menu: [string, string, string, number?][] = [
      ["overview", "home", zh ? "个人中心" : "Minha conta"],
      ["notificacoes", "bell", zh ? "通知中心" : "Notificações", summary?.unreadNotifications],
      ["pedidos", "box", zh ? "我的订单" : "Meus pedidos", c.total],
      ["cupons", "coupon", zh ? "我的优惠券" : "Meus cupons", summary?.coupons?.length],
      ["favoritos", "heart", zh ? "我的收藏" : "Favoritos"],
      ["historico", "clock", zh ? "浏览记录" : "Vistos recentemente"],
      ["endereco", "pin", zh ? "收货地址" : "Endereços"],
      ["carteira", "wallet", zh ? "钱包余额" : "Carteira"],
      ["devolucoes", "refund", zh ? "退款售后" : "Devoluções e reembolsos", activeReturns],
      ["avaliacoes", "star", zh ? "我的评价" : "Avaliações", summary?.toReview],
      ["notas", "invoice", zh ? "电子发票 NF-e" : "Notas fiscais (NF-e)"],
      ["ajuda", "headset", zh ? "客服帮助" : "Ajuda"],
      ["config", "gear", zh ? "账户与安全" : "Conta e segurança"],
    ];
    const orderFilters: [string, string, string, number][] = [
      ["pendingPay", "wallet", zh ? "待付款" : "A pagar", c.pendingPay],
      ["toShip", "box", zh ? "待发货" : "Preparando", c.toShip],
      ["shipping", "truck", zh ? "待收货" : "A receber", c.shipping],
      ["avaliacoes", "chat", zh ? "待评价" : "Avaliar", summary?.toReview || 0],
      ["devolucoes", "refund", zh ? "退款售后" : "Reembolsos", activeReturns],
    ];
    const go = (tab: string, filter = "all") => { setDashTab(tab); setOrderFilter(filter); };
    const titles: Record<string, string> = { ...Object.fromEntries(menu.map(([v, , label]) => [v, label])),
      perfil: zh ? "个人信息" : "Meus dados", senha: zh ? "修改密码" : "Alterar senha" };
    const isAgent = user.role === "agent" && user.agent?.status === "approved";
    const memberLabel = isAgent ? (zh ? "认证代理" : "Revendedor verificado")
      : user.role === "agent" ? (zh ? "代理审核中" : "Revenda em análise")
      : user.role === "admin" ? (zh ? "商家管理员" : "Administrador")
      : (zh ? "PEIRUMAN 会员" : "Membro PEIRUMAN");
    return (
      <div className="max-w-6xl mx-auto px-4 pb-8 md:py-10 bg-neutral-50 md:bg-transparent min-h-[70vh]">
        <AccountTopBar zh={zh} title={titles[dashTab] || (zh ? "个人中心" : "Minha conta")}
          unread={summary?.unreadNotifications || 0}
          onBack={dashTab !== "overview" ? () => go("overview") : undefined}
          onBell={() => go("notificacoes")} onSettings={() => go("config")} />
        {/* 用户信息：小高度白卡，用户名不被按钮挤压；退出登录在账户设置底部 */}
        <div className="mt-4 md:mt-0 bg-white border border-neutral-200 rounded-2xl px-4 py-3.5 flex items-center gap-3 min-w-0">
          <button onClick={() => go("config")} className="w-12 h-12 rounded-full bg-neutral-100 text-black font-black text-xl flex items-center justify-center shrink-0 overflow-hidden" aria-label={zh ? "账户设置" : "Configurações da conta"}>
            {user.agent?.avatarUrl ? <img src={user.agent.avatarUrl} alt="" className="w-full h-full object-cover" /> : String(user.name || "P").slice(0, 1).toUpperCase()}
          </button>
          <button onClick={() => go("config")} className="flex-1 min-w-0 text-left">
            <span className="block text-[17px] font-black truncate">{zh ? "你好" : "Olá"}, {user.name}</span>
            <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-neutral-500">
              {isAgent && <Icon name="shield" size={13} className="text-[#a8843c]" />}{memberLabel}
              <span className="truncate font-normal">· {user.email}{user.emailVerified ? " ✓" : ""}</span>
            </span>
          </button>
          <Icon name="chevron" size={18} className="text-neutral-300" />
        </div>
        {(next || user.role === "admin") && <div className="flex gap-2 flex-wrap mt-3">
          {next && <a href={next} className="inline-flex items-center min-h-[44px] bg-black text-white font-black px-5 rounded-xl text-sm">{zh ? "继续结账 →" : "Continuar compra →"}</a>}
          {user.role === "admin" && <a href="/admin" className="inline-flex items-center min-h-[44px] border border-neutral-300 bg-white font-bold px-5 rounded-xl text-sm">{zh ? "商家后台" : "Painel da loja"}</a>}
        </div>}
        {!user.emailVerified && <div className="mt-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-sm">
          <b>{zh ? "邮箱未验证" : "E-mail não confirmado"}</b> — {zh ? "请点击注册邮件里的验证链接完成验证；没收到先看垃圾箱，再点重发。" : "Clique no link enviado ao seu e-mail; se não chegou, confira o spam e toque em reenviar."}
          <button disabled={verifyCooldown > 0} className="ml-2 text-brand font-black underline disabled:opacity-40" onClick={async () => { const r = await fetch("/api/auth/verify-email", { method: "POST" }); const d = await r.json().catch(() => ({})); if (d.ok) { setVerifyCooldown(60); setVerifyMsg(zh ? "验证邮件已发送，请查收收件箱和垃圾箱，链接48小时有效" : "E-mail enviado, confira entrada e spam; link válido por 48h"); } else { if (d.waitSeconds) setVerifyCooldown(d.waitSeconds); setVerifyMsg(d.error || "Erro"); } }}>{verifyCooldown > 0 ? `${zh ? "重发" : "Reenviar"} (${verifyCooldown}s)` : (zh ? "重发验证邮件" : "Reenviar e-mail")}</button>
          {(verifyMsg || params.get("verify")) && <span className="block mt-1 font-bold">{verifyMsg || (params.get("verify") === "sent" ? (zh ? "验证邮件已发送到您的邮箱，请查收收件箱和垃圾箱（48小时内有效）" : "E-mail de confirmação enviado; confira entrada e spam (válido por 48h)") : (zh ? "验证邮件发送失败，请点上方重发；仍失败请联系客服" : "Falha ao enviar; toque em reenviar ou fale com o suporte"))}</span>}
        </div>}
        {user.role === "customer" && role === "agent" && (
          <form className="mt-4 border-2 border-black rounded-3xl p-5 space-y-3 bg-white" onSubmit={async (e: any) => {
            e.preventDefault(); setUpgradeBusy(true); setUpgradeMsg("");
            const r = await fetch("/api/account/agent-upgrade", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...upgrade, document: upgrade.document || user.document || "", documentType: user.documentType || upgrade.documentType, inviteCode: params.get("invite") || undefined }) });
            const d = await r.json().catch(() => ({})); setUpgradeBusy(false);
            if (d.ok) location.href = next && next.startsWith("/agent") ? next : (d.redirect || "/agent/identidade");
            else setUpgradeMsg(d.error || "Erro");
          }}>
            <b className="text-lg">{zh ? "升级为代理（用当前账号）" : "Virar revendedor com esta conta"}</b>
            <p className="text-sm text-gray-500">{zh ? "无需重新注册：填店铺名、店铺链接与本人 CPF/CNPJ 提交，之后上传证件照片完成实名，审核通过即可一键铺货、赚佣金 Pix 提现。"
              : "Sem novo cadastro: informe loja, link e seu CPF/CNPJ; depois envie a foto do documento. Aprovado, você lista produtos e recebe comissão via Pix."}</p>
            <input required className="w-full border rounded-xl px-4 py-3" placeholder={zh ? "店铺名" : "Nome da sua loja"}
              value={upgrade.storeName} onChange={e => setUpgrade({ ...upgrade, storeName: e.target.value })} />
            <input required className="w-full border rounded-xl px-4 py-3" placeholder={zh ? "店铺链接 slug（如 minha-loja，只用小写字母/数字/连字符）" : "Link da loja (slug, ex.: minha-loja)"}
              value={upgrade.slug} onChange={e => setUpgrade({ ...upgrade, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
            {!user.document && <>
              <div className="grid grid-cols-2 gap-2">
                {(["cpf", "cnpj"] as const).map(type => <button type="button" key={type} onClick={() => setUpgrade({ ...upgrade, documentType: type })}
                  className={`py-3 rounded-xl border font-black ${upgrade.documentType === type ? "bg-brand text-white border-brand" : "bg-white"}`}>{type.toUpperCase()}</button>)}
              </div>
              <input required inputMode="numeric" className="w-full border rounded-xl px-4 py-3"
                placeholder={upgrade.documentType === "cpf" ? "CPF · 000.000.000-00" : "CNPJ · 00.000.000/0001-00"}
                value={upgrade.document} onChange={e => setUpgrade({ ...upgrade, document: e.target.value })} />
            </>}
            {user.document && <p className="text-sm text-gray-500">{zh ? "将使用账号已绑定的 CPF/CNPJ（一证一号）。" : "Será usado o CPF/CNPJ já vinculado à conta."}</p>}
            {upgradeMsg && <p className="text-sm text-red-600 font-bold">{upgradeMsg}</p>}
            <button disabled={upgradeBusy} className="bg-brand text-white font-bold px-6 py-3 rounded-full disabled:opacity-50">
              {upgradeBusy ? "..." : (zh ? "提交升级代理" : "Enviar e virar revendedor")}</button>
          </form>)}
        {user.role === "customer" && !user.document && <form className="mt-4 border rounded-2xl p-4 space-y-2" onSubmit={async (e: any) => { e.preventDefault(); const r = await fetch("/api/account/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) }); const d = await r.json().catch(() => ({})); setVerifyMsg(d.ok ? (zh ? "CPF 已绑定 ✓" : "CPF vinculado ✓") : (d.error || "Erro")); if (d.ok) setTimeout(() => location.reload(), 800); }}>
          <b className="text-sm">{zh ? "补齐 CPF 才能下单（开票与防虚假订单）" : "Informe seu CPF para comprar (NF-e e antifraude)"}</b>
          <input required inputMode="numeric" className="w-full border rounded-xl px-4 py-3" placeholder="CPF · 000.000.000-00" value={profile.document} onChange={e => setProfile({ ...profile, document: e.target.value })} />
          <input inputMode="tel" className="w-full border rounded-xl px-4 py-3" placeholder="WhatsApp · (11) 99999-9999" value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })} />
          <button className="bg-brand text-white font-bold px-6 py-2.5 rounded-full text-sm">{zh ? "保存" : "Salvar"}</button>
        </form>}
        <div className="mt-4 md:mt-6 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-6 items-start">
          <aside className="hidden md:block min-w-0 max-w-full md:sticky md:top-24">
            <nav className="flex flex-col gap-1.5 border border-neutral-200 rounded-2xl p-2 bg-white">
              {menu.map(([v, icon, label, badge]) => (
                <button key={v} onClick={() => go(v)} className={`flex items-center gap-2.5 px-4 min-h-[44px] rounded-xl text-sm font-bold whitespace-nowrap text-left ${dashTab === v ? "bg-black text-white" : "hover:bg-neutral-100"}`}>
                  <Icon name={icon} size={19} /><span className="flex-1">{label}</span>
                  {!!badge && <span className={`text-[11px] font-black rounded-full px-2 py-0.5 ${dashTab === v ? "bg-white text-black" : "bg-red-500 text-white"}`}>{badge}</span>}
                </button>))}
            </nav>
          </aside>
          <main className="min-w-0">
            <h2 className="hidden md:block text-lg font-black mb-4">{titles[dashTab] || ""}</h2>
            {dashTab === "overview" && <div className="space-y-3">
              {/* 代理转化 / 身份识别：普通用户推广卡，已开通代理切换代理中心（真实收益） */}
              {user.role === "customer" && (
                <section className="rounded-2xl bg-black text-white p-5">
                  <p className="flex items-center gap-2 text-[13px] font-black tracking-[0.14em] text-[#c9a86a]"><Icon name="users" size={18} />PEIRUMAN {zh ? "合作伙伴" : "PARCEIROS"}</p>
                  <h3 className="mt-2 text-[22px] leading-snug font-black">{zh ? "你来销售，我们发货" : "Você vende, a gente entrega"}</h3>
                  <p className="mt-1.5 text-sm text-white/70">{zh ? "巴西本地仓库 · 无需囤货 · 一件代发，佣金 Pix 提现" : "Estoque no Brasil · sem estoque próprio · dropshipping, comissão via Pix"}</p>
                  <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
                    <Link href="/parceiros" className="inline-flex items-center min-h-[44px] text-sm font-bold text-white/85 underline underline-offset-4">{zh ? "了解代理合作方式" : "Como funciona"}</Link>
                    <Link href="/conta?tab=register&role=agent" className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-white text-black text-sm font-black">{zh ? "立即加入" : "Quero revender"}<Icon name="chevron" size={16} /></Link>
                  </div>
                </section>)}
              {user.role === "agent" && !isAgent && (
                <section className="rounded-2xl bg-black text-white p-5">
                  <p className="flex items-center gap-2 text-[13px] font-black tracking-[0.14em] text-[#c9a86a]"><Icon name="shield" size={18} />{zh ? "代理审核中" : "REVENDA EM ANÁLISE"}</p>
                  <p className="mt-2 text-sm text-white/75">{zh ? "完成实名认证并通过审核后，即可一键铺货、赚佣金。" : "Conclua a verificação de identidade para listar produtos e ganhar comissão."}</p>
                  <Link href={user.mustChangePassword ? "/conta/trocar-senha" : "/agent/identidade"} className="mt-4 inline-flex items-center min-h-[44px] px-5 rounded-xl bg-white text-black text-sm font-black">{zh ? "去完成认证" : "Verificar identidade"}</Link>
                </section>)}
              {isAgent && (
                <section className="rounded-2xl bg-black text-white p-5">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <p className="flex items-center gap-2 text-[13px] font-black tracking-[0.14em] text-[#c9a86a]"><Icon name="shield" size={18} />{zh ? "认证代理" : "REVENDEDOR VERIFICADO"}</p>
                    <Link href="/agent" className="inline-flex items-center gap-1 min-h-[44px] text-sm font-black text-white">{zh ? "进入代理工作台" : "Área do revendedor"}<Icon name="chevron" size={16} /></Link>
                  </div>
                  <div className="grid grid-cols-3 gap-3 mt-2">
                    <div className="min-w-0"><div className="text-[11px] text-white/60 truncate">{zh ? "累计代理收益" : "Ganhos totais"}</div>
                      <div className="font-black text-lg truncate">{brl(summary?.agent?.totalEarnings || 0)}</div></div>
                    <div className="min-w-0"><div className="text-[11px] text-white/60 truncate">{zh ? "可提现" : "Disponível"}</div>
                      <div className="font-black text-lg truncate">{brl(summary?.agent?.availableEarnings || 0)}</div></div>
                    <div className="min-w-0"><div className="text-[11px] text-white/60 truncate">{zh ? "代理订单" : "Pedidos"}</div>
                      <div className="font-black text-lg">{summary?.agent?.orders ?? 0}</div></div>
                  </div>
                  <div className="grid grid-cols-4 gap-1 mt-4 text-center">
                    {([["box", zh ? "代理订单" : "Pedidos", "/agent/pedidos"], ["link", zh ? "推广链接" : "Minha loja", "/agent/loja"],
                       ["image", zh ? "商品素材" : "Materiais", "/agent/materiais"], ["wallet", zh ? "收益结算" : "Ganhos", "/agent/carteira"]] as [string, string, string][])
                      .map(([icon, label, href]) => (
                      <Link key={href} href={href} className="flex flex-col items-center gap-1.5 py-2 rounded-xl active:bg-white/10 min-w-0">
                        <Icon name={icon} size={22} /><span className="text-[11px] font-bold leading-tight break-words">{label}</span>
                      </Link>))}
                  </div>
                </section>)}
              {/* 我的订单：五入口 + 最近一单，完整列表独立页签 */}
              <section className="border border-neutral-200 rounded-2xl p-4 bg-white">
                <div className="flex justify-between items-center gap-2"><b>{zh ? "我的订单" : "Meus pedidos"}</b>
                  <button onClick={() => go("pedidos")} className="inline-flex items-center gap-0.5 min-h-[44px] text-sm font-bold text-neutral-500">{zh ? "全部订单" : "Ver todos"}<Icon name="chevron" size={15} /></button></div>
                <div className="grid grid-cols-5 gap-1 text-center">
                  {orderFilters.map(([f, icon, label, n]) => (
                    <button key={f} onClick={() => f === "devolucoes" ? go("devolucoes") : f === "avaliacoes" ? go("avaliacoes") : go("pedidos", f)}
                      className="relative flex flex-col items-center gap-1.5 py-2.5 rounded-xl active:bg-neutral-100 min-w-0">
                      <Icon name={icon} size={24} className="text-neutral-800" />
                      {n > 0 && <span className="absolute top-0.5 right-[calc(50%-22px)] bg-red-500 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">{n}</span>}
                      <span className="text-[11px] font-bold text-neutral-600 leading-tight break-words">{label}</span>
                    </button>))}
                </div>
                <div className="border-t border-neutral-100 mt-2 pt-3">
                  <div className="text-xs font-bold text-neutral-400 mb-2">{zh ? "最近一笔订单" : "Pedido mais recente"}</div>
                  <MyOrders zh={zh} limit={1} />
                </div>
              </section>
              {/* 我的权益 */}
              <section className="border border-neutral-200 rounded-2xl p-4 bg-white">
                <b>{zh ? "我的权益" : "Meus benefícios"}</b>
                <div className="grid grid-cols-4 gap-1 mt-3 text-center">
                  {([["coupon", zh ? "优惠券" : "Cupons", summary?.coupons?.length || 0, () => go("cupons")],
                     ["heart", zh ? "我的收藏" : "Favoritos", favCount, () => go("favoritos")],
                     ["clock", zh ? "浏览记录" : "Vistos", null, () => go("historico")],
                     ["wallet", zh ? "钱包" : "Carteira", null, () => go("carteira")]] as [string, string, number | null, () => void][])
                    .map(([icon, label, n, fn]) => (
                    <button key={label} onClick={fn} className="relative flex flex-col items-center gap-1.5 py-2.5 rounded-xl active:bg-neutral-100 min-w-0">
                      <Icon name={icon} size={24} className="text-neutral-800" />
                      {!!n && <span className="absolute top-0.5 right-[calc(50%-22px)] bg-black text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">{n}</span>}
                      <span className="text-[11px] font-bold text-neutral-600 leading-tight break-words">{label}</span>
                    </button>))}
                </div>
                <button onClick={() => go("carteira")} className="mt-2 flex w-full items-center justify-between min-h-[44px] text-sm">
                  <span className="text-neutral-500">{zh ? "钱包余额" : "Saldo da carteira"}</span><b>{brl(summary?.wallet?.balance || 0)}</b>
                </button>
              </section>
              {/* 常用服务：只放已实现入口 */}
              <section className="border border-neutral-200 rounded-2xl bg-white overflow-hidden">
                <b className="block px-4 pt-4 pb-1">{zh ? "常用服务" : "Serviços"}</b>
                <nav className="divide-y divide-neutral-100">
                  {([["pin", zh ? "收货地址" : "Endereços de entrega", () => go("endereco")],
                     ["headset", zh ? "WhatsApp 客服" : "Atendimento WhatsApp", null, "/atendimento"],
                     ["invoice", zh ? "电子发票 NF-e" : "Notas fiscais (NF-e)", () => go("notas")],
                     ["bell", zh ? "消息通知" : "Notificações", () => go("notificacoes"), undefined, summary?.unreadNotifications],
                     ["shield", zh ? "账户与安全" : "Conta e segurança", () => go("config")],
                     ["globe", zh ? "语言设置" : "Idioma", () => go("config")]] as [string, string, (() => void) | null, string?, number?][])
                    .map(([icon, label, fn, href, badge]) => {
                      const inner = (<>
                        <Icon name={icon} size={21} className="text-neutral-700" />
                        <span className="flex-1 min-w-0 text-left text-[15px] font-semibold truncate">{label}</span>
                        {!!badge && <span className="bg-red-500 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">{badge}</span>}
                        <Icon name="chevron" size={16} className="text-neutral-300" /></>);
                      const cls = "flex w-full items-center gap-3 px-4 min-h-[54px] active:bg-neutral-50";
                      return href
                        ? <Link key={label} href={href} className={cls}>{inner}</Link>
                        : <button key={label} onClick={fn || undefined} className={cls}>{inner}</button>;
                    })}
                </nav>
              </section>
            </div>}
            {dashTab === "pedidos" && <div>
              <div className="flex gap-2 max-w-full overflow-x-auto pb-3 pm-rail">
                {([["all", zh ? "全部" : "Todos", c.total], ...orderFilters.filter(([f]) => !["devolucoes", "avaliacoes"].includes(f)).map(([f, , label, n]) => [f, label, n]), ["delivered", zh ? "已签收" : "Entregues", c.delivered]] as [string, string, number][]).map(([f, label, n]) => (
                  <button key={f} onClick={() => setOrderFilter(f)} className={`inline-flex items-center min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap ${orderFilter === f ? "bg-black text-white" : "bg-white border border-neutral-200"}`}>
                    {label}{n > 0 ? ` (${n})` : ""}</button>))}
              </div>
              <MyOrders zh={zh} filter={orderFilter} />
            </div>}
            {dashTab === "notificacoes" && <NotificationsPanel zh={zh} />}
            {dashTab === "favoritos" && <Favorites zh={zh} />}
            {dashTab === "endereco" && <AddressBook zh={zh} />}
            {dashTab === "cupons" && <CouponsPanel zh={zh} data={summary} />}
            {dashTab === "carteira" && <WalletPanel zh={zh} data={summary} />}
            {dashTab === "devolucoes" && <ReturnsPanel zh={zh} data={summary} />}
            {dashTab === "avaliacoes" && <ReviewsPanel zh={zh} data={summary} goOrders={() => go("pedidos", "delivered")} />}
            {dashTab === "historico" && <RecentPanel zh={zh} />}
            {dashTab === "notas" && <InvoicesPanel zh={zh} data={summary} />}
            {dashTab === "perfil" && <><ProfilePanel zh={zh} user={user} /><DataPrivacyPanel zh={zh} user={user} /></>}
            {dashTab === "senha" && <ChangePassword zh={zh} />}
            {dashTab === "ajuda" && <HelpPanel zh={zh} />}
            {dashTab === "config" && <div className="space-y-5">
              <ProfilePanel zh={zh} user={user} />
              <section className="border border-neutral-200 rounded-2xl p-4 bg-white">
                <b className="inline-flex items-center gap-2"><Icon name="lock" size={18} />{zh ? "修改密码" : "Alterar senha"}</b>
                <div className="mt-3"><ChangePassword zh={zh} /></div>
              </section>
              <LanguagePanel zh={zh} />
              <DataPrivacyPanel zh={zh} user={user} />
              <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); location.href = "/"; }}
                className="w-full min-h-[52px] rounded-xl border border-red-200 bg-white text-red-600 font-black">
                {zh ? "退出登录" : "Sair da conta"}</button>
            </div>}
          </main>
        </div>
      </div>);
  }
  const input = "w-full border rounded-xl px-4 py-3";
  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <h1 className="text-center"><img src="/logo.png" alt="PEIRUMAN" className="h-16 sm:h-20 w-auto mx-auto" /></h1>
      {next && <p className="mt-5 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl px-4 py-3 text-sm font-bold text-center">{zh ? "登录或注册后继续结账，订单会自动保存到你的账户。" : "Entre ou crie conta para finalizar. O pedido fica salvo na sua conta."}</p>}
      <div className="mt-6 flex border rounded-full overflow-hidden">
        <button onClick={() => setTab("login")} className={`flex-1 py-3 font-bold ${tab === "login" ? "bg-brand text-white" : ""}`}>{zh ? "登录" : "Entrar"}</button>
        <button onClick={() => setTab("register")} className={`flex-1 py-3 font-bold ${tab === "register" ? "bg-brand text-white" : ""}`}>{zh ? "注册" : "Criar conta"}</button>
        <button onClick={() => setTab("favoritos")} className={`flex-1 py-3 font-bold ${tab === "favoritos" ? "bg-brand text-white" : ""}`}>{zh ? "收藏" : "Favoritos"}</button>
      </div>
      {tab === "favoritos" ? <div className="mt-6"><Favorites zh={zh} /></div> : (
      <form onSubmit={submit} className="mt-6 space-y-3">
        {tab === "register" && <>
          <div className="flex gap-2">
            {[["customer", zh ? "顾客" : "Cliente"], ["agent", zh ? "代理/分销" : "Revendedor"]].map(([v, label]) => (
              <button type="button" key={v} onClick={() => setRole(v)} className={`flex-1 py-2 rounded-full border font-semibold ${role === v ? "border-brand bg-cream text-brand" : "text-gray-500"}`}>{label}</button>))}
          </div>
          <input required className={input} placeholder={zh ? "姓名" : "Nome completo"} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          {role === "customer" && <>
            <div className="grid grid-cols-2 gap-2">
              {(["cpf", "cnpj"] as const).map(type => <button type="button" key={type} onClick={() => setForm({ ...form, documentType: type })}
                className={`py-3 rounded-xl border font-black ${form.documentType === type ? "bg-brand text-white border-brand" : "bg-white"}`}>{type.toUpperCase()}</button>)}
            </div>
            <input required inputMode="numeric" className={input} placeholder={form.documentType === "cpf" ? "CPF 必填 · 000.000.000-00" : "CNPJ 必填 · 00.000.000/0001-00"} value={form.document} onChange={e => setForm({ ...form, document: e.target.value })} />
          </>}
          <input required inputMode="tel" className={input} placeholder={zh ? "WhatsApp 必填 · (11) 99999-9999" : "WhatsApp obrigatório · (11) 99999-9999"} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          {role === "agent" && <>
            <input required className={input} placeholder={zh ? "店铺名" : "Nome da sua loja"} value={form.storeName} onChange={e => setForm({ ...form, storeName: e.target.value })} />
            <input required className={input} placeholder={zh ? "店铺链接后缀（英文，如 maria）" : "Link da loja (ex: maria)"} value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
            <div className="grid grid-cols-2 gap-2">
              {(["cpf", "cnpj"] as const).map(type => <button type="button" key={type} onClick={() => setForm({ ...form, documentType: type })}
                className={`py-3 rounded-xl border font-black ${form.documentType === type ? "bg-brand text-white border-brand" : "bg-white"}`}>{type.toUpperCase()}</button>)}
            </div>
            <input required inputMode="numeric" className={input} placeholder={form.documentType === "cpf" ? "CPF 必填 · 000.000.000-00" : "CNPJ 必填 · 00.000.000/0001-00"} value={form.document} onChange={e => setForm({ ...form, document: e.target.value })} />
            <label className="block border border-dashed rounded-xl p-4 text-sm bg-cream cursor-pointer">
              <span className="font-bold">{zh ? "上传证件照片（必填，JPG/PNG/WebP，最大3MB）" : "Foto do documento (obrigatória, até 3MB)"}</span>
              <input required type="file" accept="image/jpeg,image/png,image/webp" className="block mt-3 w-full text-sm" onChange={e => {
                const file = e.target.files?.[0]; if (!file) return;
                if (file.size > 3 * 1024 * 1024) { setMsg(zh ? "证件图片不能超过 3MB" : "Imagem até 3MB"); return; }
                const reader = new FileReader();
                reader.onload = () => setForm((old: any) => ({ ...old, identityImageData: String(reader.result), identityImageName: file.name }));
                reader.readAsDataURL(file);
              }} />
              {form.identityImageName && <span className="block mt-2 text-green-700 break-all">{form.identityImageName}</span>}
            </label>
            <input className={input} placeholder={zh ? "Pix收款键" : "Chave Pix para comissão"} value={form.pixKey} onChange={e => setForm({ ...form, pixKey: e.target.value })} />
          </>}
        </>}
        <input required type="email" className={input} placeholder="E-mail" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        <input required type="password" className={input} placeholder={tab === "register" ? (zh ? "密码（至少8位，含字母+数字）" : "Senha (mín. 8, letras e números)") : (zh ? "密码" : "Senha")} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
        {tab === "login" && needTotp && <>
          <input autoFocus autoComplete="one-time-code" className={`${input} text-center text-lg font-black tracking-[0.3em]`}
            placeholder={zh ? "验证器6位验证码" : "Código de 6 dígitos"} value={totpCode}
            onChange={e => setTotpCode(e.target.value.trim())} />
          <p className="text-xs text-gray-400 text-center">{zh
            ? "打开手机验证器App（Google Authenticator 等），输入 PEIRUMAN 当前显示的6位码；手机不在身边时可输入一个恢复码（XXXX-XXXX，用一次作废）。"
            : "Abra o autenticador e digite o código atual da PEIRUMAN. Sem o celular, use um código de recuperação (XXXX-XXXX, uso único)."}</p>
        </>}
        {tab === "register" && <PasswordStrength value={form.password} zh={zh} />}
        {tab === "register" && <Captcha zh={zh} value={captcha} onChange={setCaptcha} />}
        <input type="text" name="website" autoComplete="off" tabIndex={-1} aria-hidden="true" className="hidden" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} />
        {msg && <p className="text-red-600 text-sm">{msg}</p>}
        <button className="w-full bg-brand text-white font-bold py-4 rounded-full">{tab === "login" ? (zh ? "登录" : "Entrar") : (zh ? "注册" : "Criar conta")}</button>
        {tab === "login" && <p className="text-xs text-gray-400 text-center">
          <Link href="/conta/recuperar" className="text-brand font-bold">{zh ? "忘记邮箱/密码？CPF找回" : "Esqueceu e-mail/senha? Recuperar com CPF"}</Link>
        </p>}
        {tab === "register" && role === "customer" && <p className="text-xs text-gray-400 text-center">{zh ? "CPF 一证一号用于开票与防虚假订单；注册后请查收邮箱验证链接。" : "CPF único por conta (NF-e e antifraude). Confirme o e-mail após o cadastro."}</p>}
        {tab === "register" && role === "agent" && <p className="text-xs text-gray-400 text-center">{zh ? "代理必须实名：CPF/CNPJ 二选一并上传证件，审核通过前不能铺货、公开店铺或提现。" : "Identidade obrigatória: CPF ou CNPJ + documento. Sem aprovação, loja e saque ficam bloqueados."}</p>}
      </form>)}
    </div>
  );
}
export default function Conta() { return <Suspense><ContaInner /></Suspense>; }

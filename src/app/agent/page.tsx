import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { brl } from "@/lib/utils";
import { CopyBtn } from "@/components/AdminUI";
import { LEVEL_LABELS, applicationState, labelOf } from "@/lib/agentApplication";
import { levelCost } from "@/lib/pricing";
export const dynamic = "force-dynamic";

// 线性 SVG 图标（无 Emoji）
const PATHS: Record<string, JSX.Element> = {
  box: <><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" /></>,
  store: <><path d="M4 9.5L5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12.5V20h13v-7.5M9.5 20v-5h5v5" /></>,
  receipt: <><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21V3z" /><path d="M9 8h6M9 12h6" /></>,
  wallet: <><path d="M3.5 7A2.5 2.5 0 0 1 6 4.5h12.5v3" /><path d="M3.5 7v10A2.5 2.5 0 0 0 6 19.5h14.5v-10H6A2.5 2.5 0 0 1 3.5 7z" /><circle cx="16.8" cy="14.5" r="1.1" fill="currentColor" stroke="none" /></>,
  image: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M4.5 17.5L10 12l3.5 3.5L17 12l2.5 2.5" /></>,
  share: <><circle cx="6" cy="12" r="2.6" /><circle cx="17.5" cy="5.5" r="2.6" /><circle cx="17.5" cy="18.5" r="2.6" /><path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4" /></>,
  chart: <><path d="M4 4v16h16" /><path d="M8 16v-5M12.5 16V8M17 16v-8" /></>,
  book: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15z" /><path d="M5 18.5A1.5 1.5 0 0 1 6.5 17H19v4H6.5A1.5 1.5 0 0 1 5 19.5v-1z" /></>,
  check: <path d="M4.5 12.5l5 5L19.5 6.5" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  brush: <><path d="M14.5 4.5l5 5L11 18H6v-5l8.5-8.5z" /><path d="M12.5 6.5l5 5" /></>,
};
function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">{PATHS[name]}</svg>;
}

const ORDER_STATUS: Record<string, [string, string]> = {
  created: ["待付款", "Aguardando pagamento"], paid: ["已付款·待发货", "Pago · a enviar"],
  shipped: ["已发货", "Enviado"], delivered: ["已签收", "Entregue"],
  cancelled: ["已取消", "Cancelado"], refunded: ["已退款", "Reembolsado"],
};

export default async function AgentDashboard() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  // 今日边界按巴西时区（America/Sao_Paulo，现行 UTC-3，无夏令时）
  const spDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dayStart = new Date(`${spDate}T00:00:00-03:00`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const [commissions, withdrawals, orders, listings, channels, todayClicks, recommended, todayPaidAgg, paidOrderCount] = await Promise.all([
    db.commission.findMany({ where: { agentId: agent.id } }),
    db.withdrawal.findMany({ where: { agentId: agent.id, status: { in: ["pending", "approved"] } } }),
    db.order.findMany({ where: { agentSlug: agent.slug }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.agentProduct.count({ where: { agentId: agent.id, active: true } }),
    db.agentChannel.count({ where: { agentId: agent.id } }),
    db.linkClick.count({ where: { agentSlug: agent.slug, createdAt: { gte: dayStart, lt: dayEnd } } }),
    // 规则推荐：上架且有库存，按销量降序（非 AI）
    db.product.findMany({ where: { active: true, stock: { gt: 0 } }, orderBy: [{ salesCount: "desc" }, { stock: "desc" }], take: 4,
      select: { id: true, namePt: true, nameZh: true, imageUrl: true, price: true, agentPrice: true, agentPriceSilver: true, agentPriceGold: true, salesCount: true, stock: true } }),
    db.order.aggregate({ where: { agentSlug: agent.slug, status: { in: ["paid", "shipped", "delivered"] }, createdAt: { gte: dayStart, lt: dayEnd } }, _sum: { total: true }, _count: { _all: true } }),
    db.order.count({ where: { agentSlug: agent.slug, status: { in: ["paid", "shipped", "delivered"] } } }),
  ]);
  const sum = (st: string) => commissions.filter(c => c.status === st).reduce((s, c) => s + c.amount, 0);
  const pending = sum("pending"), available = sum("available"), frozen = sum("frozen"), withdrawn = sum("withdrawn");
  const settledTotal = available + withdrawn; // 累计已结算收益
  const expected = pending + available; // 预计收益
  const withdrawable = Math.max(0, available - withdrawals.reduce((s, w) => s + w.amount, 0));
  const inRange = (d: Date) => d >= dayStart && d < dayEnd;
  const todaySales = todayPaidAgg._sum.total || 0;
  const todayPaidCount = todayPaidAgg._count._all;
  const todayExpected = commissions
    .filter(c => inRange(new Date(c.createdAt)) && ["pending", "available"].includes(c.status))
    .reduce((s, c) => s + c.amount, 0);
  const site = process.env.NEXT_PUBLIC_SITE_URL || "";
  const storeUrl = `${site}/loja/${agent.slug}`;
  const storePublic = applicationState(agent) === "approved";
  const initial = (agent.storeName || user!.name || "P").trim().charAt(0).toUpperCase();

  const finance: [string, number, string][] = [
    [zh ? "预计收益" : "Ganho previsto", expected, zh ? "待结算 + 可提现余额" : "Pendente + disponível"],
    [zh ? "待结算" : "A liquidar", pending, zh ? "签收后进入结算" : "Libera após a entrega"],
    [zh ? "可提现" : "Disponível p/ saque", withdrawable, zh ? "已扣待审提现" : "Líquido de saques em análise"],
    [zh ? "冻结中" : "Congelado", frozen, zh ? "退款申请处理中" : "Devolução em análise"],
  ];
  const overview: [string, string, string][] = [
    [zh ? "今日销售金额" : "Vendas hoje", brl(todaySales), zh ? "今日已付款/已发货/已签收订单" : "Pedidos pagos de hoje"],
    [zh ? "今日预计收益" : "Ganho previsto hoje", brl(todayExpected), zh ? "今日新增待结算/可提现佣金" : "Comissões geradas hoje"],
    [zh ? "今日成交订单" : "Pedidos hoje", String(todayPaidCount), zh ? "今日已付款订单数" : "Pedidos pagos hoje"],
    [zh ? "店铺访问" : "Cliques na loja", String(todayClicks), zh ? "今日推广链接点击" : "Cliques no link hoje"],
  ];
  const shortcuts: [string, string, string][] = [
    ["/agent/produtos", zh ? "选品铺货" : "Produtos", "box"],
    ["/agent/loja", zh ? "我的店铺" : "Minha loja", "store"],
    ["/agent/pedidos", zh ? "代理订单" : "Pedidos", "receipt"],
    ["/agent/carteira", zh ? "收益结算" : "Carteira", "wallet"],
    ["/agent/materiais", zh ? "推广素材" : "Materiais", "image"],
    ["/agent/marketing", zh ? "分享店铺" : "Divulgar", "share"],
    ["/agent/relatorios", zh ? "经营分析" : "Relatórios", "chart"],
    ["/agent/treinamento", zh ? "代理学院" : "Treinamento", "book"],
  ];
  // 新手任务：全部按真实状态自动判断，不可手动勾选
  const tasks = [
    { done: agent.identityStatus === "approved", href: "/agent/identidade", title: zh ? "完成实名认证" : "Verificar identidade" },
    { done: !!agent.storeName?.trim(), href: "/agent/loja", title: zh ? "设置店铺名称" : "Definir nome da loja" },
    { done: listings >= 1, href: "/agent/produtos", title: zh ? "铺货至少 1 款产品" : "Publicar ao menos 1 produto" },
    { done: channels > 0, href: "/agent/marketing", title: zh ? "绑定推广账号" : "Conectar conta de divulgação" },
    { done: !!agent.pixKey, href: "/agent/carteira", title: zh ? "绑定 Pix 收款键" : "Cadastrar chave Pix" },
    { done: paidOrderCount > 0, href: "/agent/marketing", title: zh ? "完成首单成交" : "Primeira venda" },
  ];
  const doneCount = tasks.filter(t => t.done).length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-5">
      {/* 身份卡 */}
      <section className="overflow-hidden rounded-3xl bg-neutral-950 text-white">
        <div className="h-1 bg-gradient-to-r from-[#8a6d3b] via-[#c9a86a] to-[#8a6d3b]" />
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-[#c9a86a]/60 bg-white/5 text-lg font-black text-[#c9a86a]">{initial}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-black sm:text-lg">{zh ? "你好，" : "Olá, "}{agent.storeName}</div>
              <div className="mt-0.5 truncate text-[11px] font-bold tracking-[0.14em] text-[#c9a86a]">PEIRUMAN · {labelOf(LEVEL_LABELS, agent.level || "bronze", zh)}</div>
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${storePublic ? "border-[#c9a86a]/60 text-[#c9a86a]" : "border-white/25 text-white/60"}`}>
              {storePublic ? (zh ? "店铺已公开" : "Loja pública") : (zh ? "店铺未公开" : "Loja não pública")}
            </span>
          </div>
          <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-[0.14em] text-white/50">{zh ? "累计已结算收益" : "Ganhos liquidados acumulados"}</div>
              <div className="mt-1 text-[28px] font-black leading-none text-[#e6cf9e] sm:text-3xl">{brl(settledTotal)}</div>
              <div className="mt-1.5 text-[11px] text-white/45">{zh ? "可提现余额 + 已提现佣金" : "Saldo disponível + já sacado"}</div>
            </div>
            <div className="ml-auto flex gap-2">
              <Link href="/agent/carteira" className="rounded-full border border-white/30 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10">{zh ? "收益明细" : "Extrato"}</Link>
              <Link href="/agent/carteira" className="rounded-full bg-[#c9a86a] px-4 py-2.5 text-sm font-black text-black hover:bg-[#d8bc82]">{zh ? "申请提现" : "Solicitar saque"}</Link>
            </div>
          </div>
        </div>
      </section>

      {/* 财务小条 */}
      <section aria-label={zh ? "财务概览" : "Resumo financeiro"} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {finance.map(([k, v, note]) => (
          <Link key={k} href="/agent/carteira" className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-3.5 hover:border-[#c9a86a] transition">
            <div className="truncate text-xs font-bold text-neutral-400">{k}</div>
            <div className="mt-1 truncate text-lg font-black text-black">{brl(v)}</div>
            <div className="mt-0.5 truncate text-[11px] text-neutral-400">{note}</div>
          </Link>
        ))}
      </section>

      {/* 经营概览（今日） */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-black">{zh ? "经营概览" : "Visão do negócio"}</h2>
          <span className="text-xs font-bold text-neutral-400">{zh ? "今日" : "Hoje"} · {spDate}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4">
          {overview.map(([k, v, note]) => (
            <div key={k} className="min-w-0">
              <div className="truncate text-xs font-bold text-neutral-400">{k}</div>
              <div className="mt-1 truncate text-xl font-black">{v}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-neutral-400">{note}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 快捷经营八宫格 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5" aria-label={zh ? "快捷经营" : "Atalhos"}>
        <div className="grid grid-cols-4 gap-x-2 gap-y-4">
          {shortcuts.map(([href, label, icon]) => (
            <Link key={href} href={href} className="group flex min-w-0 flex-col items-center gap-2 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-neutral-100 text-neutral-800 transition group-hover:bg-black group-hover:text-[#c9a86a]"><Icon name={icon} /></span>
              <span className="w-full truncate text-xs font-bold text-neutral-700">{label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* 专属店铺卡 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate font-black">{agent.storeName}</h2>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${storePublic ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}>
            {storePublic ? (zh ? "已公开营业" : "Pública") : (zh ? "未公开 · 完成实名审核后公开" : "Não pública · após aprovação")}
          </span>
        </div>
        <div className="mt-3 break-all rounded-xl bg-neutral-50 px-3.5 py-3 text-sm text-neutral-600">{storeUrl}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyBtn text={storeUrl} label={zh ? "复制链接" : "Copiar link"} />
          <Link href={`/loja/${agent.slug}`} target="_blank" className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-bold"><Icon name="eye" size={16} />{zh ? "预览店铺" : "Pré-visualizar"}</Link>
          <Link href="/agent/loja" className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-bold"><Icon name="brush" size={16} />{zh ? "装修店铺" : "Personalizar"}</Link>
          <Link href="/agent/marketing" className="inline-flex items-center gap-1.5 rounded-full bg-black px-3.5 py-1.5 text-sm font-bold text-white"><Icon name="share" size={16} />{zh ? "分享店铺" : "Compartilhar"}</Link>
        </div>
      </section>

      {/* 规则推荐选品 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-black">{zh ? "规则推荐选品" : "Sugestões por regra"}</h2>
          <span className="text-[11px] font-bold text-[#a8894f]">{zh ? "按销量与库存排序 · 非 AI 推荐" : "Por vendas e estoque · sem IA"}</span>
          <Link href="/agent/produtos" className="ml-auto inline-flex items-center gap-0.5 text-sm font-bold text-neutral-500 hover:text-black">{zh ? "去选品" : "Ver produtos"}<Icon name="chevron" size={15} /></Link>
        </div>
        {recommended.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {recommended.map(p => (
              <Link key={p.id} href="/agent/produtos" className="group min-w-0 overflow-hidden rounded-2xl border border-neutral-100 hover:border-[#c9a86a] transition">
                <span className="block aspect-square bg-neutral-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.imageUrl} alt={zh ? p.nameZh : p.namePt} className="h-full w-full object-cover" loading="lazy" />
                </span>
                <span className="block p-3">
                  <span className="block truncate text-sm font-bold">{zh ? p.nameZh : p.namePt}</span>
                  <span className="mt-1 block text-[11px] text-neutral-400">{zh ? `已售 ${p.salesCount} · 库存 ${p.stock}` : `${p.salesCount} vendidos · estoque ${p.stock}`}</span>
                  <span className="mt-1.5 block text-sm font-black text-black">{zh ? "供货价 " : "Custo "}{brl(levelCost(p, agent.level))}</span>
                  <span className="block text-[11px] text-neutral-400">{zh ? "参考售价 " : "Preço loja "}{brl(p.price)}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-neutral-400">{zh ? "暂无有库存的上架产品" : "Sem produtos com estoque no momento."}</p>}
      </section>

      {/* 新手任务（真实状态自动判断） */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-black">{zh ? "新手任务" : "Primeiros passos"}</h2>
          <span className="text-sm font-black text-[#a8894f]">{doneCount}/6</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={6}>
          <div className="h-full rounded-full bg-[#c9a86a] transition-all" style={{ width: `${(doneCount / 6) * 100}%` }} />
        </div>
        <div className="mt-2 divide-y divide-neutral-100">
          {tasks.map(t => (
            <Link key={t.title} href={t.href} className="flex items-center gap-3 py-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${t.done ? "border-[#c9a86a] bg-[#c9a86a] text-white" : "border-neutral-300 text-transparent"}`}><Icon name="check" size={14} /></span>
              <span className={`min-w-0 flex-1 truncate text-sm font-bold ${t.done ? "text-neutral-400 line-through" : "text-neutral-800"}`}>{t.title}</span>
              <span className="shrink-0 text-xs font-bold text-neutral-400">{t.done ? (zh ? "已完成" : "Feito") : (zh ? "去完成" : "Fazer")}</span>
              <span className="shrink-0 text-neutral-300"><Icon name="chevron" size={15} /></span>
            </Link>
          ))}
        </div>
        <p className="text-[11px] text-neutral-400">{zh ? "任务状态按账号真实数据自动判断，完成对应操作后自动更新。" : "Status calculado automaticamente pelos dados reais da conta."}</p>
      </section>

      {/* 最近订单 */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-black">{zh ? "最近订单" : "Pedidos recentes"}</h2>
          <Link href="/agent/pedidos" className="inline-flex items-center gap-0.5 text-sm font-bold text-neutral-500 hover:text-black">{zh ? "全部订单" : "Todos"}<Icon name="chevron" size={15} /></Link>
        </div>
        {orders.length > 0 ? (
          <div className="mt-2 divide-y divide-neutral-100">
            {orders.slice(0, 6).map(o => (
              <div key={o.id} className="flex items-center gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{o.code}</div>
                  <div className="truncate text-xs text-neutral-400">{o.customerName} · {new Date(o.createdAt).toLocaleDateString(zh ? "zh-CN" : "pt-BR", { timeZone: "America/Sao_Paulo" })}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-black">{brl(o.total)}</div>
                  <div className="text-xs font-bold text-[#a8894f]">{ORDER_STATUS[o.status]?.[zh ? 0 : 1] || o.status}</div>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-neutral-400">{zh ? "暂无订单，先铺货并分享店铺链接吧。" : "Sem pedidos ainda. Publique produtos e compartilhe seu link."}</p>}
      </section>
    </div>
  );
}

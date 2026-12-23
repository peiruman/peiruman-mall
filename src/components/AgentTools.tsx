"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";
import { usePixDiscountPercent } from "./PixDiscountProvider";
import { formatPixDiscountPercent } from "@/lib/pixDiscount";
const input = "border rounded-xl px-3 py-2 text-sm w-full";
const btn = "bg-brand text-white font-bold px-4 py-2 rounded-full text-sm";
const ghost = "border rounded-full px-3 py-1 text-sm";

export function PriceRow({ l, zh, cost, floor }: any) {
  const router = useRouter();
  const [price, setPrice] = useState(l.sellPrice);
  const [promo, setPromo] = useState(l.promoPrice || "");
  const [end, setEnd] = useState("");
  const profit = (parseFloat(price) || 0) - cost;
  const save = async (body: any) => { const d = await callApi("/api/agent", body); if (d.ok) router.refresh(); };
  return (
    <div className="border rounded-2xl p-3 bg-white text-sm space-y-2">
      <div className="flex items-center gap-3">
        <img src={l.product.imageUrl} alt="" className="w-12 h-14 object-cover rounded-xl bg-cream shrink-0" />
        <div className="flex-1 min-w-0">
          <b className="line-clamp-2">{zh ? l.product.nameZh : l.product.namePt}</b>
          <div className="text-xs text-gray-500">
            {zh ? "拿货价" : "Custo"} R$ {cost.toFixed(2)} · {zh ? "限价" : "Preço mínimo"} R$ {floor.toFixed(2)} · {zh ? "零售价" : "Varejo"} R$ {l.product.price.toFixed(2)}
            {l.promoPrice ? <> · <span className="text-red-600 font-bold">{zh ? "折扣价" : "Promo"} R$ {l.promoPrice.toFixed(2)}</span></> : null}
          </div>
        </div>
        <span className={`font-bold ${profit >= 0 ? "text-green-700" : "text-red-600"}`}>{zh ? "差价" : "Margem"} R$ {profit.toFixed(2)}</span>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <input type="number" step="0.01" min={floor} className="border rounded-full px-3 py-1 w-28" value={price} onChange={e => setPrice(e.target.value)} aria-label="sellPrice" />
        <button className={ghost} onClick={() => save({ action: "listing.update", id: l.id, sellPrice: price })}>{zh ? "改价" : "Salvar preço"}</button>
        <input type="number" step="0.01" min={floor} className="border rounded-full px-3 py-1 w-28" placeholder={zh ? "折扣价" : "Promo"} value={promo} onChange={e => setPromo(e.target.value)} />
        <input type="datetime-local" className="border rounded-full px-3 py-1" value={end} onChange={e => setEnd(e.target.value)} />
        <button className={ghost} onClick={() => save({ action: "listing.promo", id: l.id, promoPrice: promo, promoEnd: end || undefined })}>{zh ? "设限时折扣" : "Promo relâmpago"}</button>
        {l.promoPrice ? <button className={ghost} onClick={() => save({ action: "listing.promo", id: l.id, clear: true })}>{zh ? "取消折扣" : "Remover promo"}</button> : null}
        <button className={ghost} onClick={() => save({ action: "listing.update", id: l.id, pinned: !l.pinned })}>{l.pinned ? "📌 " + (zh ? "已置顶" : "Fixado") : (zh ? "置顶" : "Fixar")}</button>
        <button className={ghost} onClick={() => save({ action: "listing.update", id: l.id, active: !l.active })}>{l.active ? (zh ? "下架" : "Pausar") : (zh ? "上架" : "Ativar")}</button>
      </div>
    </div>
  );
}

export function BulkPriceForm({ zh }: any) {
  const router = useRouter();
  const [mode, setMode] = useState("markup_cost"); const [percent, setPercent] = useState(30); const [msg, setMsg] = useState("");
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
      e.preventDefault();
      const d = await callApi("/api/agent", { action: "listing.bulkPrice", mode, percent });
      if (d.ok) { setMsg(zh ? `已改 ${d.changed} 款，低于限价跳过 ${d.skipped} 款` : `${d.changed} preços atualizados, ${d.skipped} ignorados (abaixo do mínimo)`); router.refresh(); }
    }}>
      <div className="font-bold">{zh ? "批量改价" : "Reajuste em massa"}</div>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <select className="border rounded-xl px-3 py-2" value={mode} onChange={e => setMode(e.target.value)}>
          <option value="markup_cost">{zh ? "拿货价加价 %" : "Markup sobre custo %"}</option>
          <option value="markup_retail">{zh ? "零售价加价 %" : "Markup sobre varejo %"}</option>
          <option value="discount_retail">{zh ? "零售价折扣 %" : "Desconto sobre varejo %"}</option>
        </select>
        <input type="number" step="0.5" className="border rounded-xl px-3 py-2 w-24" value={percent} onChange={e => setPercent(parseFloat(e.target.value))} />
        <button className={btn}>{zh ? "应用到全部已铺货" : "Aplicar a todos"}</button>
        {msg && <span className="text-green-700 text-xs">{msg}</span>}
      </div>
      <p className="text-xs text-gray-400">{zh ? "低于商家限价的产品会自动跳过并提示。" : "Produtos abaixo do preço mínimo são ignorados."}</p>
    </form>
  );
}

export function CouponForm({ zh, coupon }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(coupon || { code: "", type: "percent", value: 10, minOrder: 0, usageLimit: "", expiresAt: "" });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/agent", { action: "coupon.save", data: f }); if (d.ok) router.refresh();
    }}>
      <div className="font-bold">{coupon ? (zh ? "编辑优惠券" : "Editar cupom") : (zh ? "新建我的优惠券" : "Novo cupom da minha loja")}</div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <input required className={input} placeholder={zh ? "券码 如 LOJA10" : "Código"} value={f.code} onChange={e => set("code", e.target.value.toUpperCase())} />
        <select className={input} value={f.type} onChange={e => set("type", e.target.value)}>
          <option value="percent">{zh ? "百分比 %" : "Percentual %"}</option><option value="fixed">{zh ? "固定金额 R$" : "Valor fixo R$"}</option>
        </select>
        <input required type="number" step="0.01" className={input} placeholder={zh ? "面额" : "Valor"} value={f.value} onChange={e => set("value", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder={zh ? "最低消费" : "Pedido mínimo"} value={f.minOrder} onChange={e => set("minOrder", e.target.value)} />
        <input type="number" className={input} placeholder={zh ? "可用次数（空不限）" : "Limite de uso"} value={f.usageLimit || ""} onChange={e => set("usageLimit", e.target.value)} />
        <input type="datetime-local" className={input} value={f.expiresAt ? String(f.expiresAt).slice(0, 16) : ""} onChange={e => set("expiresAt", e.target.value)} />
      </div>
      <button className={btn}>{zh ? "保存（提交审核）" : "Salvar"}</button>
    </form>
  );
}

export function PromotionForm({ zh, products }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>({ type: "full_reduction", titlePt: "", titleZh: "", threshold: 99, discount: 15, bundlePrice: "", endsAt: "", productIds: [] as string[] });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const toggle = (id: string) => set("productIds", f.productIds.includes(id) ? f.productIds.filter((x: string) => x !== id) : [...f.productIds, id]);
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/agent", { action: "promotion.save", data: f }); if (d.ok) router.refresh();
    }}>
      <div className="font-bold">{zh ? "新建营销活动" : "Nova promoção"}</div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <select className={input} value={f.type} onChange={e => set("type", e.target.value)}>
          <option value="full_reduction">{zh ? "满减活动" : "Desconto progressivo"}</option>
          <option value="flash">{zh ? "限时秒杀（折扣率）" : "Oferta relâmpago"}</option>
          <option value="bundle">{zh ? "组合套装价" : "Kit promocional"}</option>
        </select>
        <input required className={input} placeholder={zh ? "活动名（葡语）" : "Título"} value={f.titlePt} onChange={e => set("titlePt", e.target.value)} />
        <input className={input} placeholder={zh ? "活动名（中文）" : "Título (chinês)"} value={f.titleZh} onChange={e => set("titleZh", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder={zh ? "满减门槛 R$" : "Valor mínimo"} value={f.threshold} onChange={e => set("threshold", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder={zh ? "减额 R$ / 秒杀折扣率0.2" : "Desconto"} value={f.discount} onChange={e => set("discount", e.target.value)} />
        <input type="number" step="0.01" className={input} placeholder={zh ? "套装价 R$" : "Preço do kit"} value={f.bundlePrice} onChange={e => set("bundlePrice", e.target.value)} />
        <input type="datetime-local" className={input} value={f.endsAt} onChange={e => set("endsAt", e.target.value)} />
      </div>
      <div className="text-sm"><div className="font-bold mb-1">{zh ? "参与产品（秒杀/套装必选，满减空=全店）" : "Produtos participantes"}</div>
        <div className="flex flex-wrap gap-2">{products.map((p: any) => (
          <button type="button" key={p.id} onClick={() => toggle(p.id)}
            className={`px-3 py-1 rounded-full border text-xs ${f.productIds.includes(p.id) ? "bg-brand text-white border-brand" : ""}`}>{zh ? p.nameZh : p.namePt}</button>))}
        </div></div>
      <button className={btn}>{zh ? "创建活动（提交审核）" : "Criar promoção"}</button>
    </form>
  );
}

export function CustomerForm({ zh }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>({ name: "", email: "", phone: "", tags: "", note: "", nextFollowUpAt: "" });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/agent", { action: "customer.save", data: f }); if (d.ok) router.refresh();
    }}>
      <div className="font-bold">{zh ? "新增/更新客户" : "Novo cliente"}</div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <input className={input} placeholder={zh ? "姓名" : "Nome"} value={f.name} onChange={e => set("name", e.target.value)} />
        <input required type="email" className={input} placeholder="E-mail" value={f.email} onChange={e => set("email", e.target.value)} />
        <input className={input} placeholder="WhatsApp" value={f.phone} onChange={e => set("phone", e.target.value)} />
        <input className={input} placeholder={zh ? "标签（逗号分隔）" : "Tags"} value={f.tags} onChange={e => set("tags", e.target.value)} />
        <input type="date" className={input} value={f.nextFollowUpAt} onChange={e => set("nextFollowUpAt", e.target.value)} />
        <input className={input} placeholder={zh ? "备注" : "Observação"} value={f.note} onChange={e => set("note", e.target.value)} />
      </div>
      <button className={btn}>{zh ? "保存客户" : "Salvar"}</button>
    </form>
  );
}

export function SectionForm({ zh, section }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(section || { type: "text", titlePt: "", titleZh: "", contentPt: "", contentZh: "", imageUrl: "", linkUrl: "", sort: 0, visible: true });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-2" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/agent", { action: "section.save", data: f }); if (d.ok) router.refresh();
    }}>
      <div className="font-bold text-sm">{section ? (zh ? "编辑栏目" : "Editar seção") : (zh ? "新增店铺栏目" : "Nova seção da loja")}</div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <select className={input} value={f.type} onChange={e => set("type", e.target.value)}>
          <option value="banner">{zh ? "横幅海报" : "Banner"}</option><option value="text">{zh ? "文字公告" : "Texto"}</option>
          <option value="featured">{zh ? "主推产品" : "Destaques"}</option><option value="coupon">{zh ? "优惠券区" : "Cupons"}</option>
          <option value="reviews">{zh ? "顾客评价" : "Avaliações"}</option>
        </select>
        <input className={input} placeholder={zh ? "标题（葡语）" : "Título"} value={f.titlePt} onChange={e => set("titlePt", e.target.value)} />
        <input className={input} placeholder={zh ? "标题（中文）" : "Título (chinês)"} value={f.titleZh} onChange={e => set("titleZh", e.target.value)} />
        <input className={input} placeholder={zh ? "内容（葡语）" : "Conteúdo"} value={f.contentPt} onChange={e => set("contentPt", e.target.value)} />
        <input className={input} placeholder={zh ? "内容（中文）" : "Conteúdo (chinês)"} value={f.contentZh} onChange={e => set("contentZh", e.target.value)} />
        <input className={input} placeholder={zh ? "图片URL" : "Imagem URL"} value={f.imageUrl || ""} onChange={e => set("imageUrl", e.target.value)} />
        <input className={input} placeholder={zh ? "链接URL" : "Link URL"} value={f.linkUrl || ""} onChange={e => set("linkUrl", e.target.value)} />
        <input type="number" className={input} placeholder={zh ? "排序" : "Ordem"} value={f.sort} onChange={e => set("sort", e.target.value)} />
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.visible !== false} onChange={e => set("visible", e.target.checked)} />{zh ? "显示" : "Visível"}</label>
      </div>
      <button className={btn}>{zh ? "保存栏目" : "Salvar seção"}</button>
    </form>
  );
}

export function ShareChannels({ zh, slug, storeName }: any) {
  const pixDiscountPercent = usePixDiscountPercent();
  const origin = typeof location !== "undefined" ? location.origin : "";
  const text = pixDiscountPercent > 0
    ? (zh ? `${storeName} · PEIRUMAN 精选好物，Pix付款减${formatPixDiscountPercent(pixDiscountPercent)}%！`
      : `${storeName} na PEIRUMAN — ${formatPixDiscountPercent(pixDiscountPercent)}% OFF no Pix!`)
    : (zh ? `${storeName} · PEIRUMAN 精选好物！` : `${storeName} na PEIRUMAN!`);
  const mk = (ch: string) => `${origin}/loja/${slug}?utm_source=${ch}`;
  const links: [string, string][] = [
    ["WhatsApp", `https://wa.me/?text=${encodeURIComponent(text + " " + mk("whatsapp"))}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(mk("facebook"))}`],
    ["Instagram", mk("instagram")], ["TikTok", mk("tiktok")], ["Google", mk("google")],
  ];
  return (
    <div className="border rounded-2xl p-4 bg-white">
      <div className="font-bold mb-2">{zh ? "五渠道一键分享（带归因统计）" : "Compartilhar (com rastreio por canal)"}</div>
      <div className="flex flex-wrap gap-2">
        {links.map(([name, href]) => (
          <a key={name} href={href} target="_blank" rel="noreferrer" className="border rounded-full px-4 py-2 text-sm font-bold hover:bg-cream">{name}</a>))}
        <a href={`/loja/${slug}/poster`} target="_blank" className="border rounded-full px-4 py-2 text-sm font-bold hover:bg-cream">🖼️ {zh ? "分享海报" : "Cartaz"}</a>
      </div>
      <p className="text-xs text-gray-400 mt-2">{zh ? "Instagram/TikTok/Google 链接复制后发到对应平台，点击与订单自动按渠道统计。" : "Copie os links do Instagram/TikTok/Google; cliques e pedidos são rastreados por canal."}</p>
    </div>
  );
}

export function BarChart({ data, zh, money }: any) {
  const max = Math.max(1, ...data.map((d: any) => d.value));
  return (
    <div className="flex items-end gap-1 h-32 pt-4">
      {data.map((d: any, i: number) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
          <div className="text-[10px] text-gray-500">{money ? `R$${Math.round(d.value)}` : d.value}</div>
          <div className="w-full bg-brand/80 rounded-t" style={{ height: `${Math.max(4, (d.value / max) * 80)}px` }} />
          <div className="text-[10px] text-gray-400 truncate w-full text-center">{d.label}</div>
        </div>))}
    </div>
  );
}

export function PricingRow({ p }: any) {
  const router = useRouter();
  // costPrice 必须带上：pricing.product 接口按传入值写成本价，漏传会被清零
  const [f, setF] = useState<any>({ id: p.id, costPrice: p.costPrice || 0, price: p.price, agentPrice: p.agentPrice, agentPriceSilver: p.agentPriceSilver || "", agentPriceGold: p.agentPriceGold || "", minSellPrice: p.minSellPrice || "", commissionRate: p.commissionRate });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const num = "border rounded-xl px-2 py-1 w-24 text-sm";
  return (
    <div className="border rounded-2xl p-3 bg-white text-sm space-y-2">
      <b className="line-clamp-1">{p.nameZh} · {p.namePt}</b>
      <div className="flex flex-wrap gap-2 items-end">
        {[["costPrice", "成本价"], ["price", "零售价"], ["agentPrice", "青铜拿货"], ["agentPriceSilver", "白银拿货"], ["agentPriceGold", "黄金拿货"], ["minSellPrice", "限价"], ["commissionRate", "佣金率"]].map(([k, label]) => (
          <label key={k} className="text-xs text-gray-500">{label}<br />
            <input type="number" step="0.01" className={num} value={f[k]} onChange={e => set(k, e.target.value)} /></label>))}
        <button className={btn} onClick={async () => { const d = await callApi("/api/admin", { action: "pricing.product", data: f }); if (d.ok) router.refresh(); }}>保存</button>
      </div>
    </div>
  );
}

export function LevelForm({ cfg }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>(cfg);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-2" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/admin", { action: "level.save", data: f }); if (d.ok) router.refresh();
    }}>
      <div className="font-black">{f.nameZh} / {f.namePt} <span className="text-gray-400 text-xs">({f.level})</span></div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <label className="text-xs text-gray-500">佣金率<input type="number" step="0.01" className={input} value={f.commissionRate} onChange={e => set("commissionRate", e.target.value)} /></label>
        <label className="text-xs text-gray-500">团队佣金率<input type="number" step="0.01" className={input} value={f.teamRate} onChange={e => set("teamRate", e.target.value)} /></label>
        <label className="text-xs text-gray-500">升级门槛销售额<input type="number" step="1" className={input} value={f.minSales} onChange={e => set("minSales", e.target.value)} /></label>
        <input className={input} placeholder="权益（葡语）" value={f.benefitsPt || ""} onChange={e => set("benefitsPt", e.target.value)} />
        <input className={input} placeholder="权益（中文）" value={f.benefitsZh || ""} onChange={e => set("benefitsZh", e.target.value)} />
      </div>
      <button className={btn}>保存等级（同步该等级代理佣金率）</button>
    </form>
  );
}

// 激活链接只显示一次的展示块（创建/重发/强制重置共用）：关掉即无法再看，只能重发
function ActivationLinkBox({ link, message, onClose }: any) {
  const [copied, setCopied] = useState(false);
  if (!link) return null;
  return (
    <div className="border border-amber-300 bg-amber-50 rounded-2xl p-3 space-y-2 text-sm">
      <p className="font-bold text-amber-900">{message || "激活链接（只显示这一次）"}</p>
      <p className="text-xs text-amber-800">链接一次性、48 小时有效。复制后通过安全渠道（当面/私聊）发给员工本人设置密码，不要发群里。关闭后无法再查看，过期或丢失在员工列表点「重发激活链接」。</p>
      <div className="flex flex-wrap gap-2 items-center">
        <code className="flex-1 min-w-[220px] break-all bg-white border rounded-xl px-3 py-2 text-xs">{link}</code>
        <button type="button" className={btn} onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); } catch {}
        }}>{copied ? "已复制 ✓" : "复制链接"}</button>
        <button type="button" className={ghost} onClick={onClose}>我已转交，关闭</button>
      </div>
    </div>
  );
}

export function AdminUserForm({ permissions }: any) {
  const router = useRouter();
  const [f, setF] = useState<any>({ name: "", email: "", adminRole: "operator", permissions: [] as string[] });
  const [activation, setActivation] = useState<any>(null);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const toggle = (p: string) => set("permissions", f.permissions.includes(p) ? f.permissions.filter((x: string) => x !== p) : [...f.permissions, p]);
  return (
    <form className="border rounded-2xl p-4 bg-white space-y-3" onSubmit={async e => {
      e.preventDefault(); const d = await callApi("/api/admin", { action: "adminUser.save", data: f });
      if (d.ok) { setActivation(d); setF({ name: "", email: "", adminRole: "operator", permissions: [] }); router.refresh(); }
    }}>
      <div className="font-bold">新增员工子账号</div>
      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <input required className={input} placeholder="姓名" value={f.name} onChange={e => set("name", e.target.value)} />
        <input required type="email" className={input} placeholder="邮箱" value={f.email} onChange={e => set("email", e.target.value)} />
        <select className={input} value={f.adminRole} onChange={e => set("adminRole", e.target.value)}>
          <option value="operator">运营（上传产品/订单/代理）</option><option value="support">客服（订单/售后/评价）</option>
          <option value="marketing">营销（活动/素材/产品）</option><option value="finance">财务（对账/提现）</option>
          <option value="super">超级管理员（全部权限，慎给）</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">{permissions.map(([key, zhLabel]: any) => (
        <button type="button" key={key} onClick={() => toggle(key)}
          className={`px-3 py-1 rounded-full border text-xs ${f.permissions.includes(key) ? "bg-brand text-white border-brand" : ""}`}>+{zhLabel}</button>))}
      </div>
      <p className="text-xs text-gray-400">角色自带模块权限，点选为额外追加（含「批量确认收款/批量删除/退款/提现审核」等动作级权限，不点选则按角色默认）。
        不再设置初始密码：创建后生成一次性激活链接，员工本人打开链接自己设置密码再登录。</p>
      <button className={btn}>创建账号并生成激活链接</button>
      <ActivationLinkBox link={activation?.activationLink} message={activation?.message} onClose={() => setActivation(null)} />
    </form>
  );
}

// 存量员工强制重置 / 重发激活链接（员工列表每行）
export function AdminUserActivationBtn({ userId, pending }: any) {
  const router = useRouter();
  const [activation, setActivation] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex flex-col gap-2">
      <button type="button" disabled={busy} className="text-sm border rounded-full px-3 py-1 bg-white hover:bg-neutral-100 disabled:opacity-50"
        onClick={async () => {
          if (!pending && !confirm("强制重置该员工密码？旧密码和已登录会话立即失效，员工须凭新激活链接重新设置密码。")) return;
          setBusy(true);
          const d = await callApi("/api/admin", { action: "adminUser.activationLink", id: userId });
          setBusy(false);
          if (d.ok) { setActivation(d); router.refresh(); }
        }}>{pending ? "重发激活链接" : "强制重置（发激活链接）"}</button>
      <ActivationLinkBox link={activation?.activationLink} message={activation?.message} onClose={() => setActivation(null)} />
    </span>
  );
}

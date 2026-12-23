import { db } from "@/lib/db";
import { brl } from "@/lib/utils";
import { StockBulkBar } from "@/components/BulkUI";
import { WarehousePanel } from "@/components/WarehouseUI";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// 仓库管理：SKU 库存总览（可用/锁定/账面）+ 入库/出库/盘点/预警线 + 低库存清单 + 流水筛选
// 锁定口径：下单预留时已从 stock 扣减（reservations.adjustStock -qty），故 stock=可用量，
// 锁定量=待支付且 stockReserved 订单的 OrderItem 合计，账面/实物=可用+锁定，不重复扣减。
export default async function AdminStock({ searchParams }: { searchParams: any }) {
  await requirePermission("products"); // 服务端权限守卫：无 products 权限不查数据、跳回看板
  const move = String(searchParams.move || "");
  const moveWhere = move === "in" ? { delta: { gt: 0 } }
    : move === "out" ? { delta: { lt: 0 } }
    : ["inbound", "manual", "stocktake", "reserve", "cancel", "return_restock", "exchange_ship", "init"].includes(move)
      ? { reason: move } : {};
  const [variants, plain, movements, lockedRows, pendingOrders] = await Promise.all([
    db.productVariant.findMany({ where: { active: true }, include: { product: true }, orderBy: [{ stock: "asc" }] }),
    db.product.findMany({ where: { active: true, variants: { none: { active: true } } }, orderBy: { stock: "asc" } }),
    db.stockMovement.findMany({ where: moveWhere, include: { product: true, variant: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.orderItem.groupBy({
      by: ["productId", "variantId"],
      where: { order: { stockReserved: true, paymentStatus: "pending", status: "created" } },
      _sum: { qty: true },
    }),
    db.order.count({ where: { stockReserved: true, paymentStatus: "pending", status: "created" } }),
  ]);
  const lockedByVariant = new Map<string, number>();
  const lockedByProduct = new Map<string, number>();
  for (const r of lockedRows) {
    if (r.variantId) lockedByVariant.set(r.variantId, (lockedByVariant.get(r.variantId) || 0) + (r._sum.qty || 0));
    else lockedByProduct.set(r.productId, (lockedByProduct.get(r.productId) || 0) + (r._sum.qty || 0));
  }
  const lockedTotal = [...lockedByVariant.values(), ...lockedByProduct.values()].reduce((s, n) => s + n, 0);
  const low = variants.filter(v => v.stock <= v.lowStockAt);
  const lowPlain = plain.filter(p => p.stock <= 10);
  const outCount = variants.filter(v => v.stock <= 0).length + plain.filter(p => p.stock <= 0).length;
  const filter = searchParams.filter || "";
  const q = String(searchParams.q || "").trim().toLowerCase();
  const matchQ = (s: string) => !q || s.toLowerCase().includes(q);
  const shownVariants = variants.filter(v =>
    (filter === "low" ? v.stock <= v.lowStockAt && v.stock > 0 : filter === "out" ? v.stock <= 0 : true)
    && matchQ(`${v.skuCode} ${v.nameZh} ${v.namePt} ${v.product.nameZh} ${v.product.namePt}`));
  const shownPlain = plain.filter(p =>
    (filter === "low" ? p.stock <= 10 && p.stock > 0 : filter === "out" ? p.stock <= 0 : true)
    && matchQ(`${p.nameZh} ${p.namePt}`));
  const reasonMap: any = {
    order: "下单扣减", reserve: "下单预留锁定", cancel: "取消/超时释放", return_restock: "退货回补",
    manual: "手工调整", inbound: "📥 入库", stocktake: "🔢 盘点", exchange_ship: "换货发出", init: "初始库存",
  };
  const panelRows = [
    ...variants.map(v => ({
      key: v.id, productId: v.productId, variantId: v.id,
      label: `${v.skuCode} ${v.product.nameZh} ${v.nameZh}`,
      stock: v.stock, locked: lockedByVariant.get(v.id) || 0, lowStockAt: v.lowStockAt,
    })),
    ...plain.map(p => ({
      key: p.id, productId: p.id, variantId: null,
      label: `${p.nameZh}（单规格）`, stock: p.stock, locked: lockedByProduct.get(p.id) || 0, lowStockAt: 10,
    })),
  ];
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full border ${active ? "bg-brand text-white font-bold" : "bg-white"}`;
  const moveTabs: [string, string][] = [["", "全部流水"], ["in", "📥 入库记录"], ["out", "📤 出库记录"],
    ["inbound", "手工入库"], ["stocktake", "盘点"], ["manual", "手工调整"], ["reserve", "下单锁定"],
    ["cancel", "取消释放"], ["return_restock", "退货回补"]];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">仓库 / 库存管理{filter === "low" ? " · 低库存筛选" : filter === "out" ? " · 缺货筛选" : ""}</h1>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
        {[
          ["SKU / 单规格", `${variants.length} / ${plain.length}`, "/admin/estoque"],
          ["⚠️ 低库存", String(low.length + lowPlain.length), "/admin/estoque?filter=low"],
          ["🚫 缺货", String(outCount), "/admin/estoque?filter=out"],
          ["🔒 锁定量（待支付）", `${lockedTotal} 件`, "/admin/pedidos?stage=pending_payment"],
          ["待支付订单", `${pendingOrders} 单`, "/admin/pedidos?stage=pending_payment"],
        ].map(([label, value, href]) => (
          <a key={label} href={href} className="border rounded-2xl bg-white p-3 hover:shadow-md transition">
            <div className="text-xs text-gray-500">{label}</div><div className="text-xl font-black">{value}</div>
          </a>))}
      </div>
      <p className="text-xs text-gray-500">口径：<b>可用库存</b>=当前可售量（下单预留时已扣减）；<b>锁定量</b>=待支付订单预留、尚未付款的件数（取消/超时自动释放回可用）；<b>账面合计</b>=可用+锁定≈货架实物。盘点请按可用口径填实盘数（实物 − 锁定）。</p>
      <WarehousePanel rows={JSON.parse(JSON.stringify(panelRows))} focusKey={searchParams.focus || ""} />
      <div className="flex gap-2 text-sm flex-wrap items-center">
        {[["", "全部"], ["low", "⚠️ 低库存"], ["out", "🚫 缺货"]].map(([v, label]) => (
          <a key={v} href={v ? `/admin/estoque?filter=${v}` : "/admin/estoque"} className={chip(filter === v)}>{label}</a>))}
        <form action="/admin/estoque" className="flex gap-2 items-center ml-auto">
          {filter && <input type="hidden" name="filter" value={filter} />}
          <input name="q" defaultValue={searchParams.q || ""} placeholder="搜 SKU / 商品名" className="border rounded-full px-3 py-1.5 bg-white" />
          <button className="border rounded-full px-3 py-1.5 font-bold bg-white">搜索</button>
        </form>
      </div>
      <StockBulkBar rows={JSON.parse(JSON.stringify([...shownVariants.map(v => ({ key: v.id, productId: v.productId, variantId: v.id, label: `${v.skuCode} ${v.nameZh}`, stock: v.stock })),
        ...shownPlain.map(p => ({ key: p.id, productId: p.id, variantId: null, label: p.nameZh, stock: p.stock }))]))} />
      {(low.length > 0 || lowPlain.length > 0) && <div className="border border-red-200 bg-red-50 rounded-2xl p-4 text-sm">
        <b className="text-red-700">⚠️ 低库存预警清单（{low.length + lowPlain.length} 项，点任意一项跳到仓库操作补货/改预警线）</b>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {low.map(v => (
            <a key={v.id} href={`/admin/estoque?focus=${v.id}#warehouse-op`}
              className="bg-white border border-red-200 text-red-700 rounded-full px-2.5 py-1 text-xs font-bold hover:bg-red-100">
              {v.skuCode} {v.nameZh} 可用 {v.stock}/预警线 {v.lowStockAt}{(lockedByVariant.get(v.id) || 0) > 0 ? ` · 锁定 ${lockedByVariant.get(v.id)}` : ""}
            </a>))}
          {lowPlain.map(p => (
            <a key={p.id} href={`/admin/estoque?focus=${p.id}#warehouse-op`}
              className="bg-white border border-red-200 text-red-700 rounded-full px-2.5 py-1 text-xs font-bold hover:bg-red-100">
              {p.nameZh}（单规格）可用 {p.stock}/预警线 10
            </a>))}
        </div></div>}
      <section className="border rounded-2xl bg-white overflow-x-auto">
        <div className="font-bold p-4 pb-2">SKU 库存（{shownVariants.length + shownPlain.length}{filter || q ? ` / 全部 ${variants.length + plain.length}` : ""}）</div>
        <table className="w-full text-sm min-w-[760px]"><thead><tr className="text-left text-gray-400 border-y">
          <th className="p-3">SKU</th><th className="p-3">商品 / 规格</th><th className="p-3">零售/供货</th>
          <th className="p-3">可用库存</th><th className="p-3">🔒 锁定</th><th className="p-3">账面合计</th><th className="p-3">预警线</th><th className="p-3">条码</th></tr></thead>
          <tbody>{shownVariants.map(v => {
            const locked = lockedByVariant.get(v.id) || 0;
            return (
            <tr key={v.id} className="border-b last:border-0">
              <td className="p-3 font-bold">{v.skuCode}</td>
              <td className="p-3">{v.product.nameZh}<br /><span className="text-gray-400 text-xs">{v.nameZh} · {v.namePt}</span></td>
              <td className="p-3">{brl(v.price)} / {brl(v.agentPrice)}</td>
              <td className={`p-3 font-black ${v.stock <= v.lowStockAt ? "text-red-600" : ""}`}>{v.stock}{v.stock <= v.lowStockAt ? " ⚠️" : ""}</td>
              <td className={`p-3 ${locked ? "font-bold text-amber-700" : "text-gray-400"}`}>{locked || "—"}</td>
              <td className="p-3">{v.stock + locked}</td>
              <td className="p-3">{v.lowStockAt}</td><td className="p-3">{v.barcode || "—"}</td></tr>); })}
            {shownPlain.map(p => {
              const locked = lockedByProduct.get(p.id) || 0;
              return (
              <tr key={p.id} className="border-b last:border-0">
                <td className="p-3 text-gray-400">单规格</td><td className="p-3">{p.nameZh}</td>
                <td className="p-3">{brl(p.price)} / {brl(p.agentPrice)}</td>
                <td className={`p-3 font-black ${p.stock <= 10 ? "text-red-600" : ""}`}>{p.stock}{p.stock <= 10 ? " ⚠️" : ""}</td>
                <td className={`p-3 ${locked ? "font-bold text-amber-700" : "text-gray-400"}`}>{locked || "—"}</td>
                <td className="p-3">{p.stock + locked}</td>
                <td className="p-3">10</td><td className="p-3">—</td></tr>); })}
          </tbody></table>
      </section>
      <section className="border rounded-2xl bg-white p-4">
        <div className="font-bold mb-2">库存流水（最近100条）</div>
        <div className="flex gap-1.5 flex-wrap text-xs mb-3">
          {moveTabs.map(([v, label]) => (
            <a key={v} href={v ? `/admin/estoque?move=${v}` : "/admin/estoque"} className={chip(move === v)}>{label}</a>))}
        </div>
        {movements.length === 0 ? <p className="text-sm text-gray-400">暂无符合条件的流水</p> :
          <ul className="text-sm divide-y">{movements.map(m => (
            <li key={m.id} className="py-2 flex gap-3 flex-wrap">
              <span className={m.delta > 0 ? "text-green-700 font-black" : "text-red-600 font-black"}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
              <span>{m.variant ? `${m.variant.skuCode} ${m.variant.nameZh}` : m.product.nameZh}</span>
              <span className="text-gray-400">{reasonMap[m.reason] || m.reason}{m.ref ? ` · ${m.ref}` : ""} · 余 {m.balanceAfter} · {new Date(m.createdAt).toLocaleString("zh-CN")}</span>
            </li>))}</ul>}
      </section>
    </div>
  );
}

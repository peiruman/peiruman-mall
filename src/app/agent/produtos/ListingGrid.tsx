"use client";
// 代理选品市场：搜索/规则推荐/筛选tab/排序/双列卡/一键铺货弹窗（收益计算器+最低价校验）
// 佣金公式（与下单代码一致）：代理收益 = 实收售价 × max(代理佣金率, 产品佣金率)；
// 没有单独差价，供货价只是定价下限参考，禁止再用 (售价-供货价+佣金) 重复计算。
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { brl } from "@/lib/utils";
import { callApi } from "@/components/AdminUI";
import UploadBtn from "@/components/UploadBtn";

const parseArr = (s: any) => { try { const a = JSON.parse(s || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const PLACEHOLDER = "/images/placeholder.svg";

/* 线性 SVG 图标（不用 Emoji） */
const I = {
  search: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" strokeLinecap="round" /></svg>,
  lock: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  play: <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3"><path d="M7 4.5v15l13-7.5z" /></svg>,
  chevL: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5"><path d="m14 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  chevR: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5"><path d="m10 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  close: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>,
  pin: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3 shrink-0"><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>,
  imageOff: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-8 h-8"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4 4 3 3-2 4 3" strokeLinejoin="round" /></svg>,
  spark: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" strokeLinecap="round" /></svg>,
};

type TabKey = "all" | "hot" | "profit" | "new" | "clearance" | "stock";
type SortKey = "rec" | "default" | "sales" | "profit" | "priceAsc" | "new";

export default function ListingGrid({ products, listings, agentRate, zh, approved, variantPrices = [], materials = [] }: any) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [skuPrices, setSkuPrices] = useState<Record<string, string>>({});
  const [imgIdx, setImgIdx] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [editor, setEditor] = useState<any>(null);
  const [listModal, setListModal] = useState<any>(null); // { product, listing }
  const [query, setQuery] = useState(""); const [cat, setCat] = useState(""); const [onlyListed, setOnlyListed] = useState(false);
  const [tab, setTab] = useState<TabKey>("all"); const [sort, setSort] = useState<SortKey>("default");
  const [visible, setVisible] = useState(48);
  const [bulkBusy, setBulkBusy] = useState(false);

  const cats = Array.from(new Map(products.map((p: any) => [p.categoryId, p.category]).filter((x: any) => x[1])).values());
  const vpMap = Object.fromEntries(variantPrices.map((v: any) => [v.variantId, v]));
  const listingMap = Object.fromEntries(listings.map((l: any) => [l.productId, l]));
  const listedIds = useMemo(() => new Set(listings.filter((l: any) => l.active).map((l: any) => l.productId)), [listings]);

  const rate = (p: any) => Math.max(Number(agentRate) || 0, Number(p.commissionRate) || 0);
  const earn = (p: any, sell?: number) => (sell ?? Number(p.price) ?? 0) * rate(p); // 预计收益=售价×佣金率
  const floorOf = (p: any) => (p.floorPrice != null ? Number(p.floorPrice) : Number(p.agentPrice) || 0);
  const imagesOf = (p: any): string[] => {
    const imgs = parseArr(p.imagesJson).filter((u: any) => u && u !== PLACEHOLDER);
    if (imgs.length) return imgs;
    return p.imageUrl && p.imageUrl !== PLACEHOLDER ? [p.imageUrl] : [];
  };
  // 规则推荐分：销量 + 预计收益 + 佣金率 + 有库存（纯规则排序，未接入 AI）
  const recScore = (p: any) => (Number(p.salesCount) || 0) + earn(p) * 2 + rate(p) * 100 + ((Number(p.stock) || 0) > 0 ? 5 : 0);
  const recIds = useMemo(() => new Set([...products].sort((a: any, b: any) => recScore(b) - recScore(a)).slice(0, 8).map((p: any) => p.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, agentRate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = products.filter((p: any) => {
      if (cat && p.categoryId !== cat) return false;
      if (onlyListed && !listedIds.has(p.id)) return false;
      if (tab === "clearance" && !(Number(p.compareAtPrice) > Number(p.price))) return false;
      if (tab === "stock" && !((Number(p.stock) || 0) > 0)) return false;
      if (q) {
        const hay = [p.nameZh, p.namePt, p.slug, p.category?.nameZh, p.category?.namePt,
          ...(p.variants || []).map((v: any) => v.skuCode)].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const by: Record<SortKey, (a: any, b: any) => number> = {
      rec: (a, b) => recScore(b) - recScore(a),
      default: () => 0, // 综合：保持服务端销量序
      sales: (a, b) => (b.salesCount || 0) - (a.salesCount || 0),
      profit: (a, b) => earn(b) - earn(a),
      priceAsc: (a, b) => (a.price || 0) - (b.price || 0),
      new: (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    };
    return [...list].sort(by[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, query, cat, onlyListed, tab, sort, listedIds, agentRate]);
  const shown = filtered.slice(0, visible);

  const TABS: { key: TabKey; zh: string; pt: string; sort?: SortKey }[] = [
    { key: "all", zh: "全部", pt: "Todos" },
    { key: "hot", zh: "热销榜", pt: "Mais vendidos", sort: "sales" },
    { key: "profit", zh: "高收益", pt: "Maior ganho", sort: "profit" },
    { key: "new", zh: "新品", pt: "Novidades", sort: "new" },
    { key: "clearance", zh: "清仓", pt: "Liquidação" },
    { key: "stock", zh: "有库存", pt: "Em estoque" },
  ];
  const pickTab = (t: (typeof TABS)[number]) => { setTab(t.key); if (t.sort) setSort(t.sort); setVisible(48); };
  const applyRec = () => { setTab("all"); setSort("rec"); setVisible(48); };

  return (
    <div className="mt-5 max-w-full overflow-x-hidden">
      {!approved && (
        <p className="mb-4 flex items-start gap-2 bg-neutral-100 border border-neutral-300 text-neutral-700 rounded-2xl px-4 py-3 text-sm">
          <span className="mt-0.5">{I.lock}</span>
          <span>{zh
            ? "实名 + 人脸认证通过后开通铺货；现在可以先浏览选品、看预计收益，认证完成后再一键铺货（去「实名认证」完成）。"
            : "A adição de produtos é liberada após identidade + verificação facial. Por enquanto você pode navegar e ver os ganhos estimados."}</span>
        </p>)}

      {/* 规则推荐横幅（未接入 AI，不冒充 AI） */}
      <div className="mb-3 rounded-2xl bg-neutral-900 text-white px-4 py-3 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 text-gold font-black text-sm">{I.spark}{zh ? "规则推荐" : "Recomendação por regras"}</span>
        <span className="text-xs text-neutral-300 flex-1 min-w-[180px]">
          {zh ? "按销量、库存与佣金率规则排序，未接入 AI。点右侧应用推荐排序，带金色标的产品为当前规则推荐前 8 名。"
              : "Ordenado por regras de vendas, estoque e comissão — sem IA. Toque para aplicar; o selo dourado marca os 8 primeiros."}
        </span>
        <button onClick={applyRec} className={`rounded-full px-4 py-1.5 text-xs font-black shrink-0 ${sort === "rec" ? "bg-gold text-black" : "bg-white text-black"}`}>
          {sort === "rec" ? (zh ? "已应用推荐排序" : "Aplicado") : (zh ? "应用推荐排序" : "Aplicar ordenação")}
        </button>
      </div>

      {/* 搜索 */}
      <label className="flex items-center gap-2 border border-neutral-300 rounded-full px-3.5 py-2 bg-white text-neutral-500 focus-within:border-neutral-900">
        {I.search}
        <input value={query} onChange={e => { setQuery(e.target.value); setVisible(48); }}
          placeholder={zh ? "搜索商品名 / SKU / 品类…" : "Buscar por nome, SKU ou categoria…"}
          className="flex-1 min-w-0 outline-none text-sm text-neutral-900 bg-transparent" />
        {query && <button onClick={() => setQuery("")} className="text-neutral-400 shrink-0" aria-label="clear">{I.close}</button>}
      </label>

      {/* 筛选 tab */}
      <div className="flex gap-1.5 mt-3 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map(t => (
          <button key={t.key} onClick={() => pickTab(t)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border ${tab === t.key ? "bg-neutral-900 text-white border-neutral-900" : "bg-white text-neutral-700 border-neutral-300"}`}>
            {zh ? t.zh : t.pt}</button>))}
      </div>

      {/* 次行：分类 / 只看已铺货 / 排序 / 共N件 / 批量 */}
      <div className="flex gap-2 flex-wrap mt-2 items-center">
        <select value={cat} onChange={e => { setCat(e.target.value); setVisible(48); }}
          className="border border-neutral-300 rounded-full px-3 py-1.5 text-xs bg-white max-w-[42vw]">
          <option value="">{zh ? "全部分类" : "Todas categorias"}</option>
          {cats.map((c: any) => <option key={c.id} value={c.id}>{zh ? c.nameZh : c.namePt}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs font-bold">
          <input type="checkbox" checked={onlyListed} onChange={e => { setOnlyListed(e.target.checked); setVisible(48); }} />
          {zh ? "只看已铺货" : "Só na loja"}</label>
        <select value={sort} onChange={e => { setSort(e.target.value as SortKey); setVisible(48); }}
          className="border border-neutral-300 rounded-full px-3 py-1.5 text-xs bg-white max-w-[42vw]" aria-label={zh ? "排序" : "Ordenar"}>
          <option value="default">{zh ? "综合排序" : "Relevância"}</option>
          <option value="rec">{zh ? "规则推荐" : "Por regras"}</option>
          <option value="sales">{zh ? "销量优先" : "Vendas"}</option>
          <option value="profit">{zh ? "收益优先" : "Maior ganho"}</option>
          <option value="priceAsc">{zh ? "价格低到高" : "Menor preço"}</option>
          <option value="new">{zh ? "新品优先" : "Novidades"}</option>
        </select>
        <span className="text-xs text-neutral-500">{zh ? `共 ${filtered.length} 件` : `${filtered.length} produtos`}</span>
        <button disabled={!selected.length || !approved || bulkBusy}
          className="ml-auto bg-neutral-900 text-white rounded-full px-3.5 py-1.5 text-xs font-bold disabled:opacity-40"
          onClick={async () => { setBulkBusy(true); const d = await callApi("/api/agent", { action: "listing.bulk", productIds: selected }); setBulkBusy(false); if (d.ok) { setSelected([]); router.refresh(); } }}>
          {zh ? `批量铺货（${selected.length}）` : `Adicionar selecionados (${selected.length})`}
        </button>
      </div>

      {shown.length === 0 && (
        <p className="text-center text-sm text-neutral-400 py-14">
          {zh ? "没有符合条件的产品，换个关键词或筛选试试。" : "Nenhum produto com esses filtros."}</p>)}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3 mt-3">
        {shown.map((p: any) => {
          const imgs = imagesOf(p); const idx = Math.min(imgIdx[p.id] || 0, Math.max(imgs.length - 1, 0));
          const listing = listingMap[p.id]; const listed = listedIds.has(p.id);
          const sellRef = listed && listing?.sellPrice ? Number(listing.sellPrice) : Number(p.price);
          return (
          <div key={p.id} className="border border-neutral-200 rounded-2xl bg-white overflow-hidden shadow-sm hover:shadow-md transition flex flex-col min-w-0">
            <div className="relative aspect-square bg-cream">
              {playing === p.id && p.videoUrl
                ? <video src={p.videoUrl} autoPlay controls playsInline className="w-full h-full object-cover bg-black" />
                : imgs.length
                  ? <img src={imgs[idx]} alt={zh ? p.nameZh : p.namePt} className="w-full h-full object-cover cursor-pointer"
                      onClick={() => setDetail(p)} onError={(e: any) => { e.currentTarget.src = PLACEHOLDER; }} />
                  : <button onClick={() => setDetail(p)} className="w-full h-full flex flex-col items-center justify-center gap-1 text-neutral-400">
                      {I.imageOff}<span className="text-[11px]">{zh ? "暂无图片" : "Sem imagem"}</span></button>}
              <div className="absolute top-1.5 left-1.5 flex flex-col items-start gap-1">
                {recIds.has(p.id) && <span className="bg-gold text-black text-[10px] font-black px-1.5 py-0.5 rounded-full">{zh ? "规则推荐" : "Recomendado"}</span>}
                {Number(p.compareAtPrice) > Number(p.price) && <span className="bg-neutral-900 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">{zh ? "清仓" : "Liquidação"}</span>}
              </div>
              {listed && <span className="absolute top-1.5 right-1.5 bg-green-700 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">{zh ? "已铺货" : "Na loja"}</span>}
              {/* 素材完整性小标 */}
              <div className="absolute bottom-1.5 right-1.5 flex gap-1">
                {!imgs.length && <span className="bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded-full">{zh ? "无图" : "Sem foto"}</span>}
                {!p.videoUrl && <span className="bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded-full">{zh ? "无视频" : "Sem vídeo"}</span>}
              </div>
              {p.videoUrl && playing !== p.id && (
                <button onClick={() => setPlaying(p.id)}
                  className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 bg-black/75 text-white text-[10px] font-black px-2 py-1 rounded-full">
                  {I.play}{zh ? "视频" : "Vídeo"}</button>)}
              {imgs.length > 1 && <>
                <button aria-label="prev" className="absolute left-1 top-1/2 -translate-y-1/2 bg-white/85 rounded-full w-6 h-6 flex items-center justify-center"
                  onClick={() => setImgIdx({ ...imgIdx, [p.id]: (idx - 1 + imgs.length) % imgs.length })}>{I.chevL}</button>
                <button aria-label="next" className="absolute right-1 top-1/2 -translate-y-1/2 bg-white/85 rounded-full w-6 h-6 flex items-center justify-center"
                  onClick={() => setImgIdx({ ...imgIdx, [p.id]: (idx + 1) % imgs.length })}>{I.chevR}</button>
              </>}
            </div>
            <div className="p-2.5 text-xs space-y-1.5 flex-1 flex flex-col min-w-0">
              <div className="font-bold text-[13px] leading-snug line-clamp-2 min-h-[2.2em] cursor-pointer break-words" onClick={() => setDetail(p)}>{zh ? p.nameZh : p.namePt}</div>
              <div className="flex items-center gap-1 text-[11px] text-neutral-500">{I.pin}{zh ? "巴西本地发货" : "Envio local no Brasil"}</div>
              <div className="grid grid-cols-3 gap-1 text-center">
                <div className="bg-cream rounded-lg py-1 px-0.5 min-w-0"><div className="text-[10px] text-neutral-500">{zh ? "供货价" : "Custo"}</div>
                  <b className="block truncate">{brl(p.agentPrice)}</b>
                  <div className="text-[9px] text-neutral-400 leading-tight">{zh ? "定价下限参考" : "ref. mínimo"}</div></div>
                <div className="bg-cream rounded-lg py-1 px-0.5 min-w-0"><div className="text-[10px] text-neutral-500">{zh ? "建议售价" : "Sugerido"}</div>
                  <b className="block truncate">{brl(p.price)}</b>
                  {Number(p.compareAtPrice) > Number(p.price) && <div className="text-[10px] text-neutral-400 line-through truncate">{brl(p.compareAtPrice)}</div>}</div>
                <div className="bg-green-50 rounded-lg py-1 px-0.5 min-w-0"><div className="text-[10px] text-neutral-500">{zh ? "预计单笔收益" : "Ganho est."}</div>
                  <b className="block truncate text-green-700">{brl(earn(p, sellRef))}</b>
                  <div className="text-[10px] text-neutral-400">{zh ? "售价" : "preço"}×{(rate(p) * 100).toFixed(0)}%</div></div>
              </div>
              <div className="text-[11px] text-neutral-500 truncate">
                {zh ? "销量" : "Vendas"} {p.salesCount ?? 0} · {zh ? "库存" : "Estoque"} {p.stock ?? 0}
                {parseArr(p.colorsJson).length > 0 && <> · {parseArr(p.colorsJson).join("/")}</>}</div>
              <div className="flex gap-1.5 items-center mt-auto pt-1">
                <button disabled={!approved} className="flex-1 min-w-0 bg-neutral-900 text-white font-black py-2 text-xs rounded-full disabled:opacity-40 truncate"
                  onClick={() => setListModal({ product: p, listing })}>
                  {listed ? (zh ? "更新售价" : "Atualizar preço") : (zh ? "一键铺货" : "Adicionar à loja")}
                </button>
                <button className="border border-neutral-300 rounded-full px-2.5 py-2 text-xs font-bold bg-white shrink-0" onClick={() => setDetail(p)}>{zh ? "详情" : "Detalhes"}</button>
                <label className="flex items-center gap-0.5 text-[11px] shrink-0" title={zh ? "勾选后批量铺货" : "Selecionar p/ lote"}>
                  <input type="checkbox" checked={selected.includes(p.id)}
                    onChange={e => setSelected(e.target.checked ? [...selected, p.id] : selected.filter(id => id !== p.id))} />
                  {zh ? "批量" : "Lote"}</label>
              </div>
              {listed && (
                <button className="w-full border border-dashed border-gold text-neutral-800 font-bold py-1.5 text-[11px] rounded-full"
                  onClick={() => setEditor({ product: p, listing })}>
                  {zh ? "编辑我的专属版（标题/卖点/封面/价格）" : "Editar minha versão"}</button>)}
              {(p.variants || []).length > 0 && <details className="border-t border-neutral-100 pt-1.5 space-y-1">
                <summary className="text-[11px] font-bold cursor-pointer">{zh ? `多规格 SKU（${p.variants.length}）` : `SKUs (${p.variants.length})`}</summary>
                {p.variants.map((v: any) => {
                  const vFloor = v.floorPrice != null ? Number(v.floorPrice) : Number(v.agentPrice) || 0;
                  const vPrice = parseFloat(skuPrices[v.id] ?? vpMap[v.id]?.sellPrice ?? v.price);
                  const below = listed && vPrice < vFloor - 0.001;
                  return (
                  <div key={v.id} className="text-xs">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 min-w-0 truncate">{zh ? v.nameZh : v.namePt} · {zh ? "供货" : "custo"} {brl(v.agentPrice)} · {zh ? "库存" : "estoque"} {v.stock}</span>
                      {listed && <>
                        <input type="number" step="0.01" className={`border rounded-full px-2 py-0.5 w-[4.5rem] shrink-0 ${below ? "border-red-500 text-red-600" : ""}`} disabled={!approved}
                          value={skuPrices[v.id] ?? vpMap[v.id]?.sellPrice ?? v.price}
                          onChange={e => setSkuPrices({ ...skuPrices, [v.id]: e.target.value })} />
                        <button disabled={!approved || below} className="border border-neutral-300 rounded-full px-2 py-0.5 font-bold disabled:opacity-40 shrink-0"
                          onClick={async () => { const d = await callApi("/api/agent", { action: "variantPrice.save", variantId: v.id, sellPrice: skuPrices[v.id] ?? vpMap[v.id]?.sellPrice ?? v.price }); if (d.ok) router.refresh(); }}>
                          {zh ? "保存" : "Salvar"}</button></>}
                    </div>
                    {below && <div className="text-[10px] text-red-600">{zh ? `低于最低价 ${brl(vFloor)}，不可保存` : `Abaixo do mínimo ${brl(vFloor)}`}</div>}
                  </div>); })}
              </details>}
            </div>
          </div>); })}
      </div>
      {filtered.length > visible && <div className="text-center mt-4">
        <button className="border border-neutral-300 rounded-full px-5 py-2 text-sm font-bold bg-white" onClick={() => setVisible(v => v + 48)}>
          {zh ? `加载更多（${visible}/${filtered.length}）` : `Carregar mais (${visible}/${filtered.length})`}</button></div>}

      {listModal && <ListingModal key={listModal.product.id} p={listModal.product} listing={listModal.listing} zh={zh}
        agentRate={agentRate} rate={rate(listModal.product)} floor={floorOf(listModal.product)} approved={approved}
        onClose={() => setListModal(null)} onDone={() => { setListModal(null); router.refresh(); }} />}
      {detail && <DetailModal p={detail} zh={zh} images={imagesOf(detail)} onClose={() => setDetail(null)}
        rate={rate(detail)} earn={earn(detail)} floor={floorOf(detail)} />}
      {editor && <ListingEditor key={editor.listing.id} product={editor.product} listing={editor.listing}
        materials={materials} zh={zh} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); router.refresh(); }} />}
    </div>
  );
}

/* 一键铺货弹窗：自定义售价 + 滑杆 + 实时收益计算器 + 最低价校验 */
function ListingModal({ p, listing, zh, agentRate, rate, floor, approved, onClose, onDone }: any) {
  const listed = !!listing?.active;
  const [price, setPrice] = useState<string>(String(listing?.sellPrice ?? p.price ?? ""));
  const [busy, setBusy] = useState(false);
  const sell = parseFloat(price) || 0;
  const gain = sell * rate;                       // 预计收益 = 售价 × 佣金率（不另计差价）
  const yieldPct = sell > 0 ? (gain / sell) * 100 : 0; // 收益率 = 收益/售价 = 佣金率
  const belowFloor = sell > 0 && sell < floor - 0.001;
  const belowSupply = sell > 0 && !belowFloor && sell < Number(p.agentPrice) - 0.001;
  const invalid = !approved || busy || sell <= 0 || belowFloor;
  const sliderMin = Math.max(1, Math.floor(Math.min(floor, Number(p.price) || floor) * 0.7));
  const sliderMax = Math.max(Math.ceil((Number(p.price) || floor) * 1.8), Math.ceil(floor * 2), sliderMin + 10);
  const row = "flex items-center justify-between gap-3 py-1.5 border-b border-neutral-100 last:border-0";
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center sm:p-6" onClick={onClose}>
      <div className="bg-white w-full max-w-md max-h-[92vh] overflow-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-3 text-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-black text-lg leading-snug">{listed ? (zh ? "更新售价" : "Atualizar preço") : (zh ? "一键铺货" : "Adicionar à loja")}</h3>
            <p className="text-neutral-500 text-xs line-clamp-2 break-words">{zh ? p.nameZh : p.namePt}</p>
          </div>
          <button onClick={onClose} className="bg-neutral-100 rounded-full w-9 h-9 flex items-center justify-center shrink-0" aria-label="close">{I.close}</button>
        </div>

        <div>
          <label className="font-bold text-xs text-neutral-600">{zh ? "我的售价（BRL）" : "Meu preço de venda (BRL)"}</label>
          <div className="flex items-center gap-2 mt-1">
            <span className="font-black">R$</span>
            <input type="number" step="0.01" min="0" inputMode="decimal" value={price}
              onChange={e => setPrice(e.target.value)}
              className={`border rounded-full px-4 py-2.5 w-36 text-base font-black outline-none ${belowFloor ? "border-red-500 text-red-600" : "border-neutral-300 focus:border-neutral-900"}`} />
            <span className="text-xs text-neutral-500">{zh ? `建议 ${brl(p.price)}` : `Sugerido ${brl(p.price)}`}</span>
          </div>
          <input type="range" min={sliderMin} max={sliderMax} step="0.5" value={Math.min(Math.max(sell || sliderMin, sliderMin), sliderMax)}
            onChange={e => setPrice(e.target.value)} className="w-full mt-3 accent-neutral-900" aria-label={zh ? "售价滑杆" : "Preço"} />
          <div className="flex justify-between text-[10px] text-neutral-400">
            <span>{brl(sliderMin)}</span>
            <span className="text-gold font-bold">{zh ? `最低价 ${brl(floor)}` : `Mínimo ${brl(floor)}`}</span>
            <span>{brl(sliderMax)}</span>
          </div>
        </div>

        {belowFloor && (
          <p className="bg-red-50 border border-red-300 text-red-700 rounded-xl px-3 py-2 text-xs font-bold">
            {zh ? `售价低于最低价 ${brl(floor)}，不可提交。请调高到最低价或以上。`
                : `Preço abaixo do mínimo ${brl(floor)}. Ajuste para continuar.`}</p>)}
        {belowSupply && (
          <p className="bg-amber-50 border border-amber-300 text-amber-800 rounded-xl px-3 py-2 text-xs font-bold">
            {zh ? `提醒：售价低于供货价 ${brl(p.agentPrice)}（定价下限参考），可能亏损推广，请确认。`
                : `Atenção: preço abaixo do custo de referência ${brl(p.agentPrice)}.`}</p>)}

        {/* 实时收益计算器 */}
        <div className="bg-cream rounded-2xl px-4 py-3">
          <div className={row}><span className="text-neutral-500">{zh ? "售价" : "Preço de venda"}</span><b>{brl(sell)}</b></div>
          <div className={row}><span className="text-neutral-500">{zh ? "佣金率" : "Comissão"}</span>
            <b>{(rate * 100).toFixed(1)}%<span className="text-[10px] text-neutral-400 font-normal">（{zh ? "代理" : "sua"} {((Number(agentRate) || 0) * 100).toFixed(0)}% / {zh ? "产品" : "produto"} {((Number(p.commissionRate) || 0) * 100).toFixed(0)}%，{zh ? "取较高者" : "vale a maior"}）</span></b></div>
          <div className={row}><span className="text-neutral-500">{zh ? "预计单笔收益" : "Ganho estimado por venda"}</span>
            <b className="text-green-700 text-lg">{brl(gain)}</b></div>
          <div className={row}><span className="text-neutral-500">{zh ? "收益率（收益 ÷ 售价）" : "Rentabilidade (ganho ÷ preço)"}</span><b>{yieldPct.toFixed(1)}%</b></div>
          <div className={row}><span className="text-neutral-500">{zh ? "供货价（定价下限参考）" : "Custo (referência mínima)"}</span><span>{brl(p.agentPrice)}</span></div>
          <p className="text-[11px] text-neutral-500 leading-relaxed pt-2">
            {zh ? "公式：预计收益 = 实收售价 × 佣金率。没有单独差价，供货价只是定价下限参考，不会再叠加计算，避免重复计算。实际收益以订单实收金额为准。"
                : "Fórmula: ganho = preço recebido × comissão. Não há margem separada; o custo é só referência de preço mínimo, sem dupla contagem."}
          </p>
        </div>

        <button disabled={invalid} className="w-full bg-neutral-900 text-white font-black py-3.5 rounded-full disabled:opacity-40"
          onClick={async () => {
            setBusy(true);
            const d = await callApi("/api/agent", { action: "listing.add", productId: p.id, sellPrice: sell });
            setBusy(false);
            if (d.ok) onDone();
          }}>
          {busy ? "..." : !approved ? (zh ? "认证通过后开通铺货" : "Libera após verificação")
            : belowFloor ? (zh ? "低于最低价，不可提交" : "Abaixo do mínimo")
            : listed ? (zh ? "确认更新售价" : "Confirmar novo preço") : (zh ? "确认铺货到我的店铺" : "Confirmar e adicionar")}
        </button>
      </div>
    </div>
  );
}

function DetailModal({ p, zh, images, onClose, rate, earn, floor }: any) {
  const [idx, setIdx] = useState(0); const [play, setPlay] = useState(false);
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onClose}>
      <div className="bg-white w-full max-w-3xl max-h-[92vh] overflow-auto rounded-t-3xl sm:rounded-3xl" onClick={e => e.stopPropagation()}>
        <div className="relative aspect-[4/3] bg-cream">
          {play && p.videoUrl ? <video src={p.videoUrl} autoPlay controls playsInline className="w-full h-full object-cover bg-black" />
            : images.length ? <img src={images[idx]} alt="" className="w-full h-full object-cover" />
            : <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-neutral-400">{I.imageOff}
                <span className="text-xs">{zh ? "暂无图片（素材待商家补充）" : "Sem imagem"}</span></div>}
          <button onClick={onClose} className="absolute top-3 right-3 bg-white rounded-full w-9 h-9 flex items-center justify-center" aria-label="close">{I.close}</button>
          {p.videoUrl && !play && <button onClick={() => setPlay(true)}
            className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 bg-black/75 text-white text-sm font-black px-4 py-2 rounded-full">
            {I.play}{zh ? "播放视频" : "Ver vídeo"}</button>}
          {!p.videoUrl && <span className="absolute bottom-3 left-3 bg-black/60 text-white text-[11px] px-2.5 py-1 rounded-full">{zh ? "暂无视频素材" : "Sem vídeo"}</span>}
        </div>
        {images.length > 1 && <div className="flex gap-2 p-3 overflow-x-auto">{images.map((src: string, i: number) =>
          <img key={i} src={src} alt="" onClick={() => { setIdx(i); setPlay(false); }}
            className={`w-16 h-16 object-cover rounded-xl cursor-pointer border-2 shrink-0 ${i === idx && !play ? "border-neutral-900" : "border-transparent"}`} />)}</div>}
        <div className="p-5 space-y-3 text-sm">
          <h3 className="text-xl font-black break-words">{zh ? p.nameZh : p.namePt}</h3>
          <div className="flex items-center gap-1 text-xs text-neutral-500">{I.pin}{zh ? "巴西本地发货" : "Envio local no Brasil"}
            <span>· {zh ? "销量" : "Vendas"} {p.salesCount ?? 0} · {zh ? "库存" : "Estoque"} {p.stock ?? 0}</span></div>
          <p className="text-neutral-600 whitespace-pre-line break-words">{zh ? p.descZh : p.descPt}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[[zh ? "供货价（下限参考）" : "Custo (ref.)", brl(p.agentPrice)], [zh ? "建议售价" : "Sugerido", brl(p.price)],
              [zh ? "最低价" : "Preço mínimo", brl(floor)], [zh ? "佣金率" : "Comissão", `${(rate * 100).toFixed(0)}%`]].map(([k, v]: any) =>
              <div key={k} className="bg-cream rounded-lg py-1.5 px-1"><div className="text-[10px] text-neutral-500">{k}</div><b>{v}</b></div>)}
          </div>
          <p className="text-green-700 font-bold">{zh ? `按建议售价预计单笔收益 ${brl(earn)}（售价 × 佣金率，不另计差价）`
            : `Ganho estimado no preço sugerido: ${brl(earn)} (preço × comissão)`}</p>
          {(p.variants || []).length > 0 && <div><div className="font-bold mb-1">SKU</div>
            {p.variants.map((v: any) => <div key={v.id} className="flex justify-between gap-2 border-b border-neutral-100 last:border-0 py-1">
              <span className="min-w-0 break-words">{zh ? v.nameZh : v.namePt} · {v.skuCode}</span>
              <span className="shrink-0">{zh ? "供货" : "custo"} {brl(v.agentPrice)} · {zh ? "库存" : "estoque"} {v.stock}</span></div>)}</div>}
        </div>
      </div>
    </div>
  );
}

function ListingEditor({ product: p, listing, materials, zh, onClose, onSaved }: any) {
  const [f, setF] = useState<any>({
    customTitlePt: listing.customTitlePt || "", customTitleZh: listing.customTitleZh || "",
    customDescPt: listing.customDescPt || "", customDescZh: listing.customDescZh || "",
    customCover: listing.customCover || "", sellPrice: listing.sellPrice ?? p.price });
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const input = "border border-neutral-300 rounded-xl px-3 py-2 text-sm w-full outline-none focus:border-neutral-900";
  const floor = p.floorPrice != null ? Number(p.floorPrice) : Number(p.agentPrice) || 0;
  const belowFloor = (parseFloat(f.sellPrice) || 0) < floor - 0.001;
  const save = async () => {
    setBusy(true); setMsg("");
    const priceRes = await callApi("/api/agent", { action: "listing.update", id: listing.id, sellPrice: f.sellPrice });
    if (!priceRes.ok) { setBusy(false); return; }
    const d = await callApi("/api/agent", { action: "studio.save", id: listing.id,
      customTitlePt: f.customTitlePt, customTitleZh: f.customTitleZh,
      customDescPt: f.customDescPt, customDescZh: f.customDescZh,
      customCover: f.customCover, customImages: f.customCover ? [f.customCover] : [],
      customVideoUrl: listing.customVideoUrl || "" });
    setBusy(false);
    if (d.ok) { setMsg(d.pendingReview ? (zh ? "已提交，待商家审核后生效" : "Em análise") : (zh ? "已保存，店铺专属版生效" : "Salvo")); setTimeout(onSaved, 700); }
  };
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center sm:p-6" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[92vh] overflow-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-3 text-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <img src={f.customCover || p.imageUrl} alt="" className="w-16 h-20 object-cover rounded-2xl bg-cream shrink-0"
            onError={(e: any) => { e.currentTarget.src = PLACEHOLDER; }} />
          <div className="flex-1 min-w-0"><h3 className="font-black text-lg">{zh ? "铺货编辑器 · 我的专属版" : "Editor da minha versão"}</h3>
            <p className="text-neutral-500 text-xs">{zh ? "改标题/卖点/封面/价格，只在你的店铺生效，与官网和其他代理不同。标题卖点过违规词检测。" : "Só vale na sua loja. Passa por verificação de conformidade."}</p></div>
          <button onClick={onClose} className="bg-neutral-100 rounded-full w-9 h-9 flex items-center justify-center shrink-0" aria-label="close">{I.close}</button>
        </div>
        <input className={input} placeholder={zh ? "我的标题（葡语）" : "Meu título (PT)"} value={f.customTitlePt} onChange={e => set("customTitlePt", e.target.value)} />
        <input className={input} placeholder={zh ? "我的标题（中文）" : "Meu título (ZH)"} value={f.customTitleZh} onChange={e => set("customTitleZh", e.target.value)} />
        <textarea className={input} rows={2} placeholder={zh ? "我的卖点（葡语）" : "Minha descrição (PT)"} value={f.customDescPt} onChange={e => set("customDescPt", e.target.value)} />
        <textarea className={input} rows={2} placeholder={zh ? "我的卖点（中文）" : "Minha descrição (ZH)"} value={f.customDescZh} onChange={e => set("customDescZh", e.target.value)} />
        <div>
          <div className="font-bold mb-1">{zh ? "专属封面图" : "Capa exclusiva"}</div>
          <div className="flex gap-2 flex-wrap items-center">
            <input className="border border-neutral-300 rounded-xl px-3 py-2 flex-1 min-w-[160px] outline-none" placeholder="URL" value={f.customCover} onChange={e => set("customCover", e.target.value)} />
            <UploadBtn accept="image/*" label={zh ? "上传封面" : "Enviar capa"} onUrl={u => set("customCover", u)} />
            <button className="border border-neutral-300 rounded-full px-3 py-1.5 font-bold bg-white" onClick={async () => {
              const d = await callApi("/api/agent", { action: "studio.aiImage", productId: p.id, prompt: f.customTitlePt || p.namePt });
              if (d.imageUrl) set("customCover", d.imageUrl); else setMsg(d.message || d.error || (zh ? "AI 作图未配置，接口已返回提示" : "IA de imagem não configurada"));
            }}>{zh ? "AI 作图" : "Imagem IA"}</button>
          </div>
          <p className="text-[11px] text-neutral-400 mt-1">{zh ? "AI 作图：商家未配置 AI 图片接口时，点击会返回未配置提示，不会生成图片。" : "Se a IA de imagem não estiver configurada, o clique retorna um aviso."}</p>
          {materials.length > 0 && <div className="mt-2"><div className="text-xs text-neutral-500 mb-1">{zh ? "从素材库选图：" : "Da biblioteca:"}</div>
            <div className="flex gap-2 overflow-x-auto">{materials.map((m: any) =>
              <img key={m.id} src={m.mediaUrl} alt={m.titleZh || m.titlePt} title={m.titleZh || m.titlePt}
                onClick={() => set("customCover", m.mediaUrl)}
                className={`w-16 h-16 object-cover rounded-xl cursor-pointer border-2 shrink-0 ${f.customCover === m.mediaUrl ? "border-neutral-900" : "border-transparent"}`} />)}</div></div>}
          <div className="flex gap-2 mt-2 overflow-x-auto">{parseArr(p.imagesJson).filter((u: string) => u && u !== PLACEHOLDER).map((src: string, i: number) =>
            <img key={i} src={src} alt="" onClick={() => set("customCover", src)}
              className={`w-16 h-16 object-cover rounded-xl cursor-pointer border-2 shrink-0 ${f.customCover === src ? "border-neutral-900" : "border-transparent"}`} />)}
            <span className="text-xs text-neutral-400 self-center shrink-0">{zh ? "官网图也可选用" : ""}</span></div>
        </div>
        <label className="flex items-center gap-2 font-bold flex-wrap">{zh ? "我的售价 BRL" : "Meu preço"}
          <input type="number" step="0.01" className={`border rounded-full px-3 py-2 w-32 outline-none ${belowFloor ? "border-red-500 text-red-600" : "border-neutral-300"}`}
            value={f.sellPrice} onChange={e => set("sellPrice", e.target.value)} />
          <span className="text-xs text-neutral-500 font-normal">{zh ? `供货 ${brl(p.agentPrice)}（下限参考）· 最低价 ${brl(floor)} · 建议 ${brl(p.price)}` : `Custo ${brl(p.agentPrice)} · Mínimo ${brl(floor)}`}</span></label>
        {belowFloor && <p className="text-red-600 text-xs font-bold">{zh ? `低于最低价 ${brl(floor)}，不可保存。` : `Abaixo do mínimo ${brl(floor)}.`}</p>}
        {msg && <p className="text-green-700 font-bold">{msg}</p>}
        <button disabled={busy || belowFloor} onClick={save} className="w-full bg-neutral-900 text-white font-black py-3.5 rounded-full disabled:opacity-40">
          {busy ? "..." : (zh ? "保存到我的店铺" : "Salvar na minha loja")}</button>
      </div>
    </div>
  );
}

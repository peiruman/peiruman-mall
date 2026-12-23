"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

// Shopee 式新品发布：基本信息 / 属性 / 描述 / 规格SKU / 物流 / 草稿·上架，中葡双语
type Cat = { id: string; slug: string; namePt: string; nameZh: string; parentId: string | null };
type Field = { key: string; labelPt: string; labelZh: string; type: string; required?: boolean; max?: number; options?: { pt: string; zh: string }[] };
type Tpl = { categorySlug: string; namePt: string; nameZh: string; fields: Field[] };

const L = {
  title: ["Publicar novo produto", "新品发布"], basic: ["Informações básicas", "基本信息"],
  img11: ["Foto principal e imagens — recomendado 1200×1500 (4:5), máx. 9, arraste para ordenar, 1ª = capa", "主图/商品图片 — 建议 1200×1500（4:5），最多9张，拖拽排序，第一张为封面"],
  imgHint: ["Dica: capa com um único item em uso (no pé/no corpo), sem montagem de várias cores — a home fica mais limpa e premium.", "提示：封面用单品上脚/上身图，不要多色拼贴图，首页展示更干净大气。"],
  addImg: ["Adicionar imagem", "添加图片"], cover: ["Capa", "封面"],
  img34: ["Imagens 3:4 (moda, máx. 9)", "3:4 图片（时尚类目，最多9张）"],
  video: ["Vídeo do produto (MP4, máx. 30MB, 10-60s)", "商品视频（MP4，≤30MB，10-60秒）"],
  addVideo: ["Adicionar vídeo", "添加视频"], namePt: ["Nome do produto (PT)", "商品名称（葡语）"],
  nameZh: ["Nome do produto (ZH)", "商品名称（中文）"], category: ["Categoria", "类别"],
  pickCat: ["Selecione a categoria", "请选择类别"], subCat: ["Subcategoria (opcional)", "二级类别（可选）"],
  attrs: ["Atributos", "商品属性"], done: ["preenchidos", "已完成"],
  fillMore: ["Preencha mais atributos para aumentar a exposição", "填写更多且准确的属性以提高产品的曝光率"],
  desc: ["Descrição", "商品描述"], descPt: ["Descrição (PT)", "描述（葡语）"], descZh: ["Descrição (ZH)", "描述（中文）"],
  blocks: ["Detalhes com imagens (texto/imagem)", "图文详情（文字/图片块）"],
  addText: ["+ Bloco de texto", "+ 文字块"], addBlockImg: ["+ Bloco de imagem", "+ 图片块"],
  specs: ["Variações / SKU", "规格 / SKU"], dim: ["Variação", "规格"], addDim: ["+ Adicionar variação", "+ 添加规格"],
  dimName: ["Nome (ex.: Cor)", "规格名（如 Cor）"], dimNameZh: ["Nome ZH (ex.: 颜色)", "规格名中文（如 颜色）"],
  dimVals: ["Opções separadas por vírgula (PT=ZH)", "选项逗号分隔（葡语=中文）"],
  gen: ["Gerar tabela SKU", "生成 SKU 表"], batch: ["Preencher em lote", "批量填"],
  costPrice: ["Custo (só loja)", "成本价（仅商家可见）"], price: ["Preço de venda (loja oficial)", "零售价（官网售价）"], agentPrice: ["Preço ao revendedor", "供货价（给代理拿货）"], stock: ["Estoque", "库存"],
  compareAtPrice: ["Preço riscado (opcional)", "划线原价（可选，>零售价进特惠）"],
  agentPriceSilver: ["Preço revendedor Silver (opcional)", "银牌代理供货价（可选）"],
  agentPriceGold: ["Preço revendedor Gold (opcional)", "金牌代理供货价（可选）"],
  minSellPrice: ["Preço mínimo de venda (opcional)", "代理最低售价限价（可选）"],
  barcode: ["Código de barras", "条码"], sku: ["SKU", "SKU编码"],
  logistics: ["Logística", "物流"], weight: ["Peso (g)", "重量（克）"],
  size: ["Dimensões C×L×A (cm)", "尺寸 长×宽×高（cm）"], freight: ["Modelo de frete", "运费模板"],
  draft: ["Salvar rascunho", "保存草稿"], publish: ["Publicar", "发布上架"],
  commission: ["Comissão do revendedor (%)", "代理佣金率（%）"], ncm: ["NCM (nota fiscal)", "NCM 税则号"],
  tplEdit: ["Editar modelo de atributos", "维护属性模板"], tplSave: ["Salvar modelo", "保存模板"],
  banned: ["Palavra proibida detectada", "检测到违规词"], required: ["obrigatório", "必填"],
  single: ["Sem variações: preço/estoque únicos acima", "无规格时使用上方统一价格/库存"],
  valImg: ["Foto real de cada opção — recomendado 1200×1500 (4:5), clique para enviar/trocar", "每个选项的实物图 — 建议 1200×1500（4:5），点击上传/更换，按实物颜色传"],
};
const FREIGHT = [
  ["correios-pac", "Correios PAC (econômico)", "Correios PAC 经济"], ["correios-sedex", "Correios SEDEX (expresso)", "Correios SEDEX 快递"],
  ["jadlog", "Jadlog", "Jadlog 物流"], ["loggi", "Loggi (entrega rápida)", "Loggi 快速配送"],
  ["frete-gratis", "Frete grátis (loja paga)", "包邮（商家承担）"], ["retirada", "Retirada na loja", "到店自提"],
];

async function uploadFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
  const d = await (await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl }) })).json();
  if (!d.ok) throw new Error(d.error || "Erro no upload");
  return d.url;
}
const parseJson = (s: any, fb: any) => { try { return JSON.parse(s || ""); } catch { return fb; } };

export default function ProductPublish({ categories, templates, product }: { categories: Cat[]; templates: Record<string, Tpl>; product?: any }) {
  const router = useRouter();
  const [lang, setLang] = useState<0 | 1>(1); // 0=PT 1=ZH
  const t = (k: keyof typeof L) => L[k][lang];
  const p = product || {};
  const [images, setImages] = useState<string[]>(parseJson(p.imagesJson, p.imageUrl ? [p.imageUrl] : []));
  const [images34, setImages34] = useState<string[]>(parseJson(p.images34Json, []));
  const [show34, setShow34] = useState(images34.length > 0);
  const [videoUrl, setVideoUrl] = useState(p.videoUrl || "");
  const [namePt, setNamePt] = useState(p.namePt || ""); const [nameZh, setNameZh] = useState(p.nameZh || "");
  const [hits, setHits] = useState<any[]>([]);
  const cat0 = categories.find(c => c.id === p.categoryId);
  const [parentId, setParentId] = useState(cat0?.parentId || cat0?.id || "");
  const [categoryId, setCategoryId] = useState(p.categoryId || "");
  const [attrs, setAttrs] = useState<Record<string, any>>(parseJson(p.attributesJson, {}));
  const [descPt, setDescPt] = useState(p.descPt || ""); const [descZh, setDescZh] = useState(p.descZh || "");
  const [blocks, setBlocks] = useState<any[]>(parseJson(p.detailBlocksJson, []));
  const [costPrice, setCostPrice] = useState(p.costPrice ?? ""); const [price, setPrice] = useState(p.price ?? ""); const [agentPrice, setAgentPrice] = useState(p.agentPrice ?? "");
  const [compareAtPrice, setCompareAtPrice] = useState(p.compareAtPrice ?? "");
  const [agentPriceSilver, setAgentPriceSilver] = useState(p.agentPriceSilver ?? "");
  const [agentPriceGold, setAgentPriceGold] = useState(p.agentPriceGold ?? "");
  const [minSellPrice, setMinSellPrice] = useState(p.minSellPrice ?? "");
  const [stock, setStock] = useState<any>(p.stock ?? 100); const [commission, setCommission] = useState<any>(Math.round((p.commissionRate ?? 0.12) * 100));
  const [ncm, setNcm] = useState(p.ncm || ""); const [skuPrefix, setSkuPrefix] = useState("");
  const initDims = parseJson(p.specDimsJson, []);
  const [dims, setDims] = useState<any[]>(initDims.length ? initDims.map((d: any, di: number) => ({ namePt: d.namePt, nameZh: d.nameZh,
      vals: d.values.map((v: any) => v.zh && v.zh !== v.pt ? `${v.pt}=${v.zh}` : v.pt).join(", "),
      // 只有第一个规格维度（如颜色）可传实物图，规格2及以后只文字
      images: di === 0 ? Object.fromEntries(d.values.filter((v: any) => v.image).map((v: any) => [v.pt, v.image])) : {} }))
    : [{ namePt: "Cor", nameZh: "颜色", vals: "", images: {} }, { namePt: "Quantidade", nameZh: "数量", vals: "", images: {} }]);
  const [rows, setRows] = useState<any[]>([]);
  const [batch, setBatch] = useState({ costPrice: "", price: "", agentPrice: "", stock: "" });
  const [weight, setWeight] = useState(p.weightGrams ?? ""); const [len, setLen] = useState(p.lengthCm ?? "");
  const [wid, setWid] = useState(p.widthCm ?? ""); const [hei, setHei] = useState(p.heightCm ?? "");
  const [freight, setFreight] = useState(p.freightTemplate || "correios-pac");
  const [busy, setBusy] = useState(""); const [msg, setMsg] = useState("");
  const [tplFields, setTplFields] = useState<any[] | null>(null); const dragIdx = useRef(-1);
  const checkTimer = useRef<any>(null);

  const parents = categories.filter(c => !c.parentId);
  const children = categories.filter(c => c.parentId === parentId);
  const selCat = categories.find(c => c.id === categoryId) || categories.find(c => c.id === parentId);
  const selParent = selCat?.parentId ? categories.find(c => c.id === selCat.parentId) : selCat;
  const tpl: Tpl = (selCat && templates[selCat.slug]) || (selParent && templates[selParent.slug]) || templates["generic"];
  const filled = tpl ? tpl.fields.filter(f => { const v = attrs[f.key]; return Array.isArray(v) ? v.length : v !== undefined && v !== ""; }).length : 0;
  // 类目切换：重置模板编辑态，属性只保留新模板字段（防旧类目属性串到新类目/模板被污染）
  const tplForCat = (catId: string): Tpl => {
    const c = categories.find(x => x.id === catId);
    const par = c?.parentId ? categories.find(x => x.id === c.parentId) : c;
    return (c && templates[c.slug]) || (par && templates[par.slug]) || templates["generic"];
  };
  const onCategoryChange = (newParentId: string, newCategoryId: string) => {
    setParentId(newParentId); setCategoryId(newCategoryId); setTplFields(null);
    const keys = new Set((tplForCat(newCategoryId || newParentId)?.fields || []).map(f => f.key));
    setAttrs(prev => Object.fromEntries(Object.entries(prev).filter(([k]) => keys.has(k))));
  };

  const checkName = (text: string) => {
    clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(async () => {
      if (!text.trim()) { setHits([]); return; }
      const d = await (await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "compliance.check", text }) })).json().catch(() => ({}));
      setHits(d.hits || []);
    }, 500);
  };

  const addImages = async (files: FileList | null, list: string[], set: (v: string[]) => void) => {
    if (!files) return; setBusy("img");
    try { const urls = [...list]; for (const f of Array.from(files)) { if (urls.length >= 9) break; urls.push(await uploadFile(f)); } set(urls.slice(0, 9)); }
    catch (e: any) { alert(e.message); } setBusy("");
  };
  const addVideo = async (file?: File) => {
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) { alert("Vídeo máx. 30MB / 视频最大30MB"); return; }
    const dur = await new Promise<number>(res => { const v = document.createElement("video"); v.preload = "metadata";
      v.onloadedmetadata = () => res(v.duration); v.onerror = () => res(0); v.src = URL.createObjectURL(file); });
    if (dur && (dur < 10 || dur > 60)) { alert(`Duração ${Math.round(dur)}s: deve ser 10-60s / 时长须10-60秒`); return; }
    setBusy("video"); try { setVideoUrl(await uploadFile(file)); } catch (e: any) { alert(e.message); } setBusy("");
  };

  const parsedDims = () => dims.map((d, di) => ({ d, di })).filter(({ d }) => d.namePt.trim() && d.vals.trim()).map(({ d, di }) => ({
    namePt: d.namePt.trim(), nameZh: d.nameZh.trim() || d.namePt.trim(),
    values: d.vals.split(/[,，]/).map((s: string) => s.trim()).filter(Boolean).map((s: string) => {
      const [pt, zh] = s.split("=").map(x => x.trim());
      return { pt, zh: zh || pt, ...(di === 0 && d.images?.[pt] ? { image: d.images[pt] } : {}) }; }),
  }));
  const genRows = () => {
    const ds = parsedDims(); if (!ds.length) { alert(lang ? "先填规格维度与选项" : "Preencha as variações"); return; }
    let combos: any[][] = [[]];
    for (const d of ds) combos = combos.flatMap(c => d.values.map((v: any) => [...c, { dimPt: d.namePt, dimZh: d.nameZh, valuePt: v.pt, valueZh: v.zh, ...(v.image ? { image: v.image } : {}) }]));
    if (combos.length > 120) { alert("Máx. 120 combinações / 组合最多120"); return; }
    setRows(combos.map((options, i) => ({ options, skuCode: "", costPrice: batch.costPrice || costPrice, price: batch.price || price, agentPrice: batch.agentPrice || agentPrice,
      stock: batch.stock || stock, barcode: "", key: options.map((o: any) => `${o.dimPt}=${o.valuePt}`).join("|") })));
  };
  const applyBatch = () => setRows(rows.map(r => ({ ...r,
    costPrice: batch.costPrice !== "" ? batch.costPrice : r.costPrice, price: batch.price !== "" ? batch.price : r.price, agentPrice: batch.agentPrice !== "" ? batch.agentPrice : r.agentPrice,
    stock: batch.stock !== "" ? batch.stock : r.stock })));

  const submit = async (publish: boolean) => {
    setBusy(publish ? "pub" : "draft"); setMsg("");
    const body = { action: "product.publish", data: {
      id: p.id, publish, images, images34: show34 ? images34 : [], videoUrl, namePt, nameZh,
      categoryId: categoryId || parentId,
      attributes: Object.fromEntries(Object.entries(attrs).filter(([k]) => (tpl?.fields || []).some(f => f.key === k))),
      brandRequired: !!tpl?.fields.find(f => f.key === "brand" && f.required),
      descPt, descZh, detailBlocks: blocks, costPrice, price, agentPrice, compareAtPrice, agentPriceSilver, agentPriceGold, minSellPrice,
      stock, commissionRate: commission / 100, ncm,
      dims: parsedDims(), skuPrefix, variantRows: rows,
      weightGrams: weight, lengthCm: len, widthCm: wid, heightCm: hei, freightTemplate: freight,
    } };
    const d = await (await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json().catch(() => ({}));
    setBusy("");
    if (d.ok) { setMsg(publish ? "✓ Publicado / 已发布上架，前台与代理选品可见" : "✓ Rascunho salvo / 草稿已保存");
      setTimeout(() => router.push("/admin/produtos"), 900); }
    else setMsg("⚠️ " + (d.error || "Erro"));
  };
  const saveTpl = async () => {
    const fields = (tplFields || tpl.fields).filter((f: any) => f.labelPt?.trim() || f.labelZh?.trim()).map((f: any, i: number) => ({
      key: f.key || `attr${i + 1}`, labelPt: f.labelPt || f.labelZh, labelZh: f.labelZh || f.labelPt,
      type: f.type || "text", required: !!f.required, max: f.type === "multi" ? 5 : undefined,
      options: ["select", "multi"].includes(f.type) ? String(f.optionsText ?? (f.options || []).map((o: any) => o.zh && o.zh !== o.pt ? `${o.pt}=${o.zh}` : o.pt).join(", "))
        .split(/[,，]/).map((x: string) => x.trim()).filter(Boolean).map((x: string) => { const [pt, zh] = x.split("=").map(y => y.trim()); return { pt, zh: zh || pt }; }) : undefined }));
    // generic 回退时按当前类目 slug 新建专属模板，不污染 generic 通用模板
    const targetSlug = tpl.categorySlug === "generic" ? (selCat?.slug || "") : tpl.categorySlug;
    if (!targetSlug) { alert(lang ? "请先选择类别，再保存属性模板" : "Selecione a categoria antes de salvar o modelo"); return; }
    const targetName = tpl.categorySlug === "generic" && selCat
      ? { namePt: `Atributos de ${selCat.namePt}`, nameZh: `${selCat.nameZh}属性` }
      : { namePt: tpl.namePt, nameZh: tpl.nameZh };
    const d = await (await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "attrTemplate.save", data: { categorySlug: targetSlug, ...targetName, fields } }) })).json();
    alert(d.ok ? "✓ Modelo salvo, recarregue a página / 模板已保存，刷新生效" : d.error);
  };

  const imgGrid = (list: string[], set: (v: string[]) => void, ratio: string) => (
    <div className="flex flex-wrap gap-2">
      {list.map((u, i) => (
        <div key={i} draggable onDragStart={() => (dragIdx.current = i)}
          onDragOver={e => e.preventDefault()}
          onDrop={() => { const a = [...list]; const [m] = a.splice(dragIdx.current, 1); a.splice(i, 0, m); set(a); }}
          className="relative w-24 cursor-move">
          <img src={u} alt="" className={`w-24 ${ratio} object-cover rounded-xl border bg-cream`} />
          {i === 0 && <span className="absolute bottom-1 left-1 bg-black/60 text-white text-xs px-1.5 rounded">{t("cover")}</span>}
          <button type="button" onClick={() => set(list.filter((_, j) => j !== i))}
            className="absolute -top-1.5 -right-1.5 bg-red-500 text-white w-5 h-5 rounded-full text-xs">×</button>
        </div>))}
      {list.length < 9 && (
        <label className={`w-24 ${ratio} border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-red-500 text-sm cursor-pointer bg-white`}>
          <span className="text-2xl">🖼️+</span>{t("addImg")}<span className="text-xs">({list.length}/9)</span>
          <input type="file" accept="image/*" multiple className="hidden" onChange={e => addImages(e.target.files, list, set)} />
        </label>)}
    </div>
  );
  const inp = "border rounded-xl px-3 py-2 w-full bg-white";
  const sec = "bg-white border rounded-2xl p-5 space-y-4";
  const h2 = "text-lg font-black";

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black">{t("title")}{p.id ? ` · ${p.nameZh || p.namePt}` : ""}</h1>
        <div className="flex border rounded-full overflow-hidden text-sm">
          {(["PT", "中文"] as const).map((s, i) => (
            <button key={s} onClick={() => setLang(i as 0 | 1)} className={`px-3 py-1.5 ${lang === i ? "bg-emerald-700 text-white" : "bg-white"}`}>{s}</button>))}
        </div>
      </div>

      <section className={sec}>
        <h2 className={h2}>{t("basic")}</h2>
        <div><p className="text-sm font-bold mb-1"><span className="text-red-500">*</span> {t("img11")}</p>
          <p className="text-xs text-gray-500 mb-2">{t("imgHint")}</p>{imgGrid(images, setImages, "h-[120px]")}</div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={show34} onChange={e => setShow34(e.target.checked)} /> {t("img34")}</label>
        {show34 && imgGrid(images34, setImages34, "h-32")}
        <div>
          <p className="text-sm font-bold mb-2">{t("video")}</p>
          {videoUrl ? <div className="flex items-center gap-3"><video src={videoUrl} controls className="w-40 h-24 rounded-xl bg-black" />
            <button className="text-red-600 text-sm" onClick={() => setVideoUrl("")}>× {lang ? "删除" : "Remover"}</button></div>
          : <label className="w-24 h-24 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-red-500 text-sm cursor-pointer">
              <span className="text-2xl">🎬+</span>{busy === "video" ? "..." : t("addVideo")}
              <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={e => addVideo(e.target.files?.[0])} /></label>}
        </div>
        {([["namePt", namePt, setNamePt], ["nameZh", nameZh, setNameZh]] as const).map(([k, v, set]) => (
          <div key={k}><p className="text-sm font-bold mb-1"><span className="text-red-500">*</span> {t(k)}</p>
            <div className="relative"><input className={inp} maxLength={120} value={v}
              placeholder={lang ? "品牌 + 商品类型 + 主要特点（材质、颜色、尺寸）" : "Marca + tipo + características"}
              onChange={e => { set(e.target.value); checkName(e.target.value); }} />
              <span className="absolute right-3 top-2.5 text-xs text-gray-400">{v.length}/120</span></div></div>
        ))}
        {hits.length > 0 && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          ⚠️ {t("banned")}：{hits.map(h => `「${h.word}」${h.suggestion}`).join("；")}</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          <div><p className="text-sm font-bold mb-1"><span className="text-red-500">*</span> {t("category")}</p>
            <select className={inp} value={parentId} onChange={e => onCategoryChange(e.target.value, e.target.value)}>
              <option value="">{t("pickCat")}</option>
              {parents.map(c => <option key={c.id} value={c.id}>{lang ? c.nameZh : c.namePt}</option>)}
            </select></div>
          {children.length > 0 && <div><p className="text-sm font-bold mb-1">{t("subCat")}</p>
            <select className={inp} value={categoryId} onChange={e => onCategoryChange(parentId, e.target.value)}>
              <option value={parentId}>—</option>
              {children.map(c => <option key={c.id} value={c.id}>{lang ? c.nameZh : c.namePt}</option>)}
            </select></div>}
        </div>
        <p className="text-xs bg-emerald-50 border border-emerald-100 rounded-xl p-3 text-emerald-900">
          {lang ? "💡 成本价=你拿货的价（仅商家可见，算毛利）· 供货价=代理拿货价 · 零售价=官网售价。代理只能看到供货价与建议零售价。"
                : "💡 Custo = seu preço de compra (só a loja vê) · Preço ao revendedor = custo do agente · Preço de venda = loja oficial."}
          {Number(costPrice) > 0 && Number(agentPrice) > 0 && <> {lang ? `供货毛利 R$ ${(Number(agentPrice)-Number(costPrice)).toFixed(2)}` : `Margem revenda R$ ${(Number(agentPrice)-Number(costPrice)).toFixed(2)}`}</>}
          {Number(costPrice) > 0 && Number(price) > 0 && <> · {lang ? `零售毛利 R$ ${(Number(price)-Number(costPrice)).toFixed(2)}` : `Margem varejo R$ ${(Number(price)-Number(costPrice)).toFixed(2)}`}</>}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <label className="text-sm">{t("costPrice")} R$<input type="number" step="0.01" className={inp} value={costPrice} onChange={e => setCostPrice(e.target.value)} /></label>
          <label className="text-sm">{t("price")} R$<input type="number" step="0.01" className={inp} value={price} onChange={e => setPrice(e.target.value)} /></label>
          <label className="text-sm">{t("agentPrice")} R$<input type="number" step="0.01" className={inp} value={agentPrice} onChange={e => setAgentPrice(e.target.value)} /></label>
          <label className="text-sm">{t("stock")}<input type="number" className={inp} value={stock} onChange={e => setStock(e.target.value)} /></label>
          <label className="text-sm">{t("commission")}<input type="number" className={inp} value={commission} onChange={e => setCommission(e.target.value)} /></label>
          <label className="text-sm">{t("compareAtPrice")} R$<input type="number" step="0.01" className={inp} value={compareAtPrice} onChange={e => setCompareAtPrice(e.target.value)} /></label>
          <label className="text-sm">{t("agentPriceSilver")} R$<input type="number" step="0.01" className={inp} value={agentPriceSilver} onChange={e => setAgentPriceSilver(e.target.value)} /></label>
          <label className="text-sm">{t("agentPriceGold")} R$<input type="number" step="0.01" className={inp} value={agentPriceGold} onChange={e => setAgentPriceGold(e.target.value)} /></label>
          <label className="text-sm">{t("minSellPrice")} R$<input type="number" step="0.01" className={inp} value={minSellPrice} onChange={e => setMinSellPrice(e.target.value)} /></label>
        </div>
      </section>

      {tpl && <section className={sec}>
        <h2 className={h2}>{t("attrs")} · {lang ? tpl.nameZh : tpl.namePt}</h2>
        <p className="text-sm text-gray-500">{lang ? "完成" : "Concluído"}: {filled} / {tpl.fields.length} · {t("fillMore")}</p>
        <div className="h-2 bg-gray-100 rounded-full"><div className="h-2 bg-emerald-600 rounded-full transition-all" style={{ width: `${tpl.fields.length ? filled / tpl.fields.length * 100 : 0}%` }} /></div>
        <div className="grid sm:grid-cols-2 gap-4">
          {tpl.fields.map(f => (
            <div key={f.key}>
              <p className="text-sm font-bold mb-1">{f.required && <span className="text-red-500">* </span>}{lang ? f.labelZh : f.labelPt}
                {f.type === "multi" && <span className="text-gray-400 font-normal"> {(attrs[f.key] || []).length}/{f.max || 5}</span>}</p>
              {f.type === "select" && <select className={inp} value={attrs[f.key] || ""} onChange={e => setAttrs({ ...attrs, [f.key]: e.target.value })}>
                <option value="">{lang ? "请选择" : "Selecione"}</option>
                {f.options?.map(o => <option key={o.pt} value={o.pt}>{lang ? o.zh : o.pt}</option>)}</select>}
              {f.type === "multi" && <div className="flex flex-wrap gap-1.5">{f.options?.map(o => {
                const cur: string[] = attrs[f.key] || []; const on = cur.includes(o.pt);
                return <button key={o.pt} type="button" onClick={() => setAttrs({ ...attrs, [f.key]: on ? cur.filter(x => x !== o.pt) : cur.length < (f.max || 5) ? [...cur, o.pt] : cur })}
                  className={`px-2.5 py-1 rounded-full border text-sm ${on ? "bg-emerald-700 text-white" : "bg-white"}`}>{lang ? o.zh : o.pt}</button>; })}</div>}
              {(f.type === "text" || f.type === "number") && <input type={f.type} className={inp} value={attrs[f.key] || ""}
                placeholder={lang ? "请输入" : "Digite"} onChange={e => setAttrs({ ...attrs, [f.key]: e.target.value })} />}
            </div>))}
        </div>
        <details className="text-sm"><summary className="cursor-pointer text-gray-500">{t("tplEdit")}（{tpl.categorySlug === "generic" && selCat ? `${selCat.slug} ← ${lang ? "新建专属模板" : "novo modelo"}` : tpl.categorySlug}）· {lang ? "可增删属性与选项" : "Adicione/remova atributos e opções"}</summary>
          <div className="space-y-2 mt-3">
            {(tplFields || tpl.fields).map((f: any, i: number) => (
              <div key={i} className="grid sm:grid-cols-[1fr_1fr_110px_2fr_auto] gap-2 items-center">
                <input className={inp} placeholder="Nome PT" value={f.labelPt || ""} onChange={e => { const a = [...(tplFields || tpl.fields)]; a[i] = { ...a[i], labelPt: e.target.value }; setTplFields(a); }} />
                <input className={inp} placeholder="中文名" value={f.labelZh || ""} onChange={e => { const a = [...(tplFields || tpl.fields)]; a[i] = { ...a[i], labelZh: e.target.value }; setTplFields(a); }} />
                <select className={inp} value={f.type} onChange={e => { const a = [...(tplFields || tpl.fields)]; a[i] = { ...a[i], type: e.target.value }; setTplFields(a); }}>
                  <option value="select">{lang ? "单选" : "Seleção"}</option><option value="multi">{lang ? "多选" : "Múltipla"}</option>
                  <option value="text">{lang ? "文本" : "Texto"}</option><option value="number">{lang ? "数字" : "Número"}</option></select>
                <input className={inp} placeholder={lang ? "选项，逗号分隔，如 Vermelho=红色, Azul=蓝色" : "Opções separadas por vírgula"}
                  value={f.optionsText ?? (f.options || []).map((o: any) => o.zh && o.zh !== o.pt ? `${o.pt}=${o.zh}` : o.pt).join(", ")}
                  onChange={e => { const a = [...(tplFields || tpl.fields)]; a[i] = { ...a[i], optionsText: e.target.value }; setTplFields(a); }} />
                <button className="text-red-500 font-bold px-2" onClick={() => setTplFields((tplFields || tpl.fields).filter((_: any, j: number) => j !== i))}>✕</button>
              </div>))}
            <button className="border rounded-full px-4 py-1.5 font-bold" onClick={() => setTplFields([...(tplFields || tpl.fields), { key: `attr${Date.now() % 100000}`, labelPt: "", labelZh: "", type: "select", optionsText: "" }])}>
              ＋ {lang ? "添加属性" : "Adicionar atributo"}</button>
            <button className="ml-2 bg-emerald-700 text-white rounded-full px-4 py-1.5 font-bold" onClick={saveTpl}>{t("tplSave")}</button>
          </div>
        </details>
      </section>}

      <section className={sec}>
        <h2 className={h2}>{t("desc")}</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-sm">{t("descPt")}<textarea rows={4} className={inp} value={descPt} onChange={e => { setDescPt(e.target.value); checkName(e.target.value); }} /></label>
          <label className="text-sm">{t("descZh")}<textarea rows={4} className={inp} value={descZh} onChange={e => { setDescZh(e.target.value); checkName(e.target.value); }} /></label>
        </div>
        <p className="text-sm font-bold">{t("blocks")}</p>
        {blocks.map((b, i) => (
          <div key={i} className="flex gap-2 items-start border rounded-xl p-2">
            {b.type === "image" ? <img src={b.url} alt="" className="w-20 h-20 object-cover rounded-lg" />
              : <div className="flex-1 grid sm:grid-cols-2 gap-2">
                  <textarea rows={2} className={inp} placeholder="PT" value={b.pt || ""} onChange={e => setBlocks(blocks.map((x, j) => j === i ? { ...x, pt: e.target.value } : x))} />
                  <textarea rows={2} className={inp} placeholder="中文" value={b.zh || ""} onChange={e => setBlocks(blocks.map((x, j) => j === i ? { ...x, zh: e.target.value } : x))} /></div>}
            <div className="flex flex-col gap-1 text-sm">
              <button onClick={() => { if (i > 0) { const a = [...blocks]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setBlocks(a); } }}>↑</button>
              <button onClick={() => { if (i < blocks.length - 1) { const a = [...blocks]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setBlocks(a); } }}>↓</button>
              <button className="text-red-600" onClick={() => setBlocks(blocks.filter((_, j) => j !== i))}>×</button>
            </div>
          </div>))}
        <div className="flex gap-2">
          <button className="border rounded-full px-4 py-1.5 text-sm" onClick={() => setBlocks([...blocks, { type: "text", pt: "", zh: "" }])}>{t("addText")}</button>
          <label className="border rounded-full px-4 py-1.5 text-sm cursor-pointer">{t("addBlockImg")}
            <input type="file" accept="image/*" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) setBlocks([...blocks, { type: "image", url: await uploadFile(f) }]); }} /></label>
        </div>
      </section>

      <section className={sec}>
        <h2 className={h2}>{t("specs")}</h2>
        {dims.map((d, i) => (
          <div key={i} className="bg-gray-50 rounded-xl p-3 space-y-2">
            <div className="flex gap-2 items-center"><b className="text-sm">{t("dim")}{i + 1}</b>
              <input className={inp} placeholder={t("dimName")} value={d.namePt} onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, namePt: e.target.value } : x))} />
              <input className={inp} placeholder={t("dimNameZh")} value={d.nameZh} onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, nameZh: e.target.value } : x))} />
              {dims.length > 1 && <button className="text-red-600" onClick={() => setDims(dims.filter((_, j) => j !== i))}>🗑</button>}</div>
            <input className={inp} placeholder={lang ? "如 Rosa=粉色, Amarelo=黄色, Café=咖色" : "Ex.: Rosa, Amarelo, Café"} value={d.vals}
              onChange={e => setDims(dims.map((x, j) => j === i ? { ...x, vals: e.target.value } : x))} />
            {i === 0 && d.vals.trim() && <div>
              <p className="text-xs text-gray-500 mb-1.5">📷 {t("valImg")}</p>
              <div className="flex flex-wrap gap-2">
                {d.vals.split(/[,，]/).map((x: string) => x.trim()).filter(Boolean).map((x: string) => {
                  const [pt, zh] = x.split("=").map(y => y.trim()); const img = d.images?.[pt];
                  return <div key={pt} className="relative w-20 text-center">
                    <label className="block cursor-pointer" title={lang ? "上传实物图" : "Enviar foto real"}>
                      {img ? <img src={img} alt={pt} className="w-20 h-20 object-cover rounded-xl border" />
                        : <span className="w-20 h-20 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-red-500 text-xs bg-white"><span className="text-xl">🖼️+</span>{lang ? "实物图" : "Foto"}</span>}
                      <input type="file" accept="image/*" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (!f) return;
                        try { const url = await uploadFile(f);
                          setDims(ds => ds.map((y, j) => j === i ? { ...y, images: { ...(y.images || {}), [pt]: url } } : y)); }
                        catch (err: any) { alert(err.message); } }} />
                    </label>
                    <p className="text-xs mt-1 truncate">{lang && zh ? zh : pt}</p>
                    {img && <button type="button" aria-label="remover foto"
                      onClick={() => setDims(ds => ds.map((y, j) => { if (j !== i) return y; const im = { ...(y.images || {}) }; delete im[pt]; return { ...y, images: im }; }))}
                      className="absolute -top-1.5 -right-1.5 bg-red-500 text-white w-5 h-5 rounded-full text-xs">×</button>}
                  </div>; })}
              </div>
            </div>}
          </div>))}
        <div className="flex flex-wrap gap-2 items-center">
          {dims.length < 3 && <button className="border rounded-full px-4 py-1.5 text-sm" onClick={() => setDims([...dims, { namePt: "", nameZh: "", vals: "", images: {} }])}>{t("addDim")}</button>}
          <input className="border rounded-xl px-3 py-1.5 w-36" placeholder="SKU prefixo 前缀" value={skuPrefix} onChange={e => setSkuPrefix(e.target.value)} />
          <button className="bg-emerald-700 text-white rounded-full px-5 py-1.5 text-sm font-bold" onClick={genRows}>{t("gen")}</button>
          <span className="text-xs text-gray-400">{t("single")}</span>
        </div>
        {rows.length > 0 && <>
          <div className="flex flex-wrap gap-2 items-end bg-amber-50 border border-amber-200 rounded-xl p-3">
            <b className="text-sm">{t("batch")}:</b>
            {(["costPrice", "price", "agentPrice", "stock"] as const).map(k => (
              <label key={k} className="text-xs">{t(k)}<input type="number" step="0.01" className="border rounded-lg px-2 py-1.5 w-24 block bg-white"
                value={batch[k]} onChange={e => setBatch({ ...batch, [k]: e.target.value })} /></label>))}
            <button className="bg-amber-500 text-white rounded-full px-4 py-1.5 text-sm" onClick={applyBatch}>{lang ? "应用到全部" : "Aplicar a todos"}</button>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500">{[lang ? "组合" : "Combinação", t("sku"), t("costPrice"), t("price"), t("agentPrice"), t("stock"), t("barcode")].map(h => <th key={h} className="py-1 pr-2">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.key} className="border-t">
                <td className="py-1.5 pr-2 whitespace-nowrap"><span className="inline-flex items-center gap-2">
                  {r.options.find((o: any) => o.image) && <img src={r.options.find((o: any) => o.image).image} alt="" className="w-9 h-9 object-cover rounded-lg border" />}
                  {r.options.map((o: any) => lang ? o.valueZh : o.valuePt).join(" · ")}</span></td>
                {(["skuCode", "costPrice", "price", "agentPrice", "stock", "barcode"] as const).map(k => (
                  <td key={k} className="pr-2 py-1"><input className="border rounded-lg px-2 py-1 w-24" value={r[k]}
                    onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} /></td>))}
              </tr>))}</tbody>
          </table></div>
        </>}
      </section>

      <section className={sec}>
        <h2 className={h2}>{t("logistics")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="text-sm">{t("weight")}<input type="number" className={inp} value={weight} onChange={e => setWeight(e.target.value)} /></label>
          <label className="text-sm">{t("size")}
            <div className="flex gap-1">{[["len", len, setLen], ["wid", wid, setWid], ["hei", hei, setHei]].map(([k, v, set]: any) => (
              <input key={k} type="number" step="0.1" className={inp} value={v} onChange={e => set(e.target.value)} />))}</div></label>
          <label className="text-sm">{t("freight")}<select className={inp} value={freight} onChange={e => setFreight(e.target.value)}>
            {FREIGHT.map(([k, pt, zh]) => <option key={k} value={k}>{lang ? zh : pt}</option>)}</select></label>
          <label className="text-sm">{t("ncm")}<input className={inp} value={ncm} onChange={e => setNcm(e.target.value)} placeholder="6115.95.00" /></label>
        </div>
      </section>

      <div className="fixed bottom-0 left-0 right-0 bg-white/95 border-t px-5 py-3 flex items-center gap-3 justify-end z-20">
        {msg && <span className="text-sm mr-auto">{msg}</span>}
        <button disabled={!!busy} onClick={() => submit(false)} className="border-2 border-emerald-700 text-emerald-800 rounded-full px-6 py-2.5 font-bold disabled:opacity-50">
          {busy === "draft" ? "..." : t("draft")}</button>
        <button disabled={!!busy} onClick={() => submit(true)} className="bg-red-500 text-white rounded-full px-8 py-2.5 font-black disabled:opacity-50">
          {busy === "pub" ? "..." : t("publish")}</button>
      </div>
    </div>
  );
}

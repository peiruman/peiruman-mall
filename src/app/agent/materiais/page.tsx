import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sanitizeForAgent } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/auth";
import { getLang } from "@/lib/i18n";
import { CopyBtn } from "@/components/AdminUI";
import AiPromo, { BatchDownload } from "./AiPromo";
export const dynamic = "force-dynamic";

const parseArr = (s: any) => { try { const a = JSON.parse(s || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const PLACEHOLDER = "/images/placeholder.svg";

/* 线性 SVG 图标（不用 Emoji） */
const I = {
  link: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5" strokeLinecap="round" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7L12.5 18.5" strokeLinecap="round" /></svg>,
  download: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 shrink-0"><path d="M12 3v12m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" /></svg>,
  image: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-8 h-8"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4 4 3 3-2 4 3" strokeLinejoin="round" /></svg>,
};

type TabKey = "all" | "image" | "video" | "copy" | "whatsapp";
const TABS: { key: TabKey; zh: string; pt: string }[] = [
  { key: "all", zh: "全部", pt: "Todos" },
  { key: "image", zh: "图片", pt: "Imagens" },
  { key: "video", zh: "视频", pt: "Vídeos" },
  { key: "copy", zh: "葡语文案", pt: "Textos (PT)" },
  { key: "whatsapp", zh: "WhatsApp 话术", pt: "WhatsApp" },
];
// 素材库真实 type：copy | image | video | poster（poster 归图片；WhatsApp 话术取文案类素材一键转发）
const matchTab = (m: any, tab: TabKey) =>
  tab === "all" ? true
  : tab === "image" ? (m.type === "image" || m.type === "poster")
  : tab === "video" ? m.type === "video"
  : m.type === "copy"; // copy / whatsapp
const typeLabel = (t: string, zh: boolean) =>
  ({ copy: zh ? "文案" : "Texto", image: zh ? "图片" : "Imagem", video: zh ? "视频" : "Vídeo", poster: zh ? "海报" : "Cartaz" } as any)[t] || t;

export default async function AgentMaterials({ searchParams }: { searchParams?: { type?: string } }) {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const tab: TabKey = TABS.some(t => t.key === searchParams?.type) ? (searchParams!.type as TabKey) : "all";
  const [materials, products, listings] = await Promise.all([
    db.material.findMany({ orderBy: [{ dailyPick: "desc" }, { createdAt: "desc" }] }),
    db.product.findMany({
      where: { active: true }, orderBy: { salesCount: "desc" }, take: 200,
      select: { id: true, slug: true, nameZh: true, namePt: true, imageUrl: true, imagesJson: true, videoUrl: true, salesCount: true },
    }),
    db.agentProduct.findMany({ where: { agentId: agent.id, active: true }, select: { productId: true, sellPrice: true } }),
  ]);
  const site = process.env.NEXT_PUBLIC_SITE_URL || "";
  const storeLink = `${site}/loja/${agent.slug}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&data=${encodeURIComponent(storeLink)}`;
  const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

  const shown = materials.filter(m => matchTab(m, tab));
  // 商品素材：已铺货优先，其次全部 active 热销，取前 12（真实图片/视频，不放假素材）
  const listingMap = Object.fromEntries(listings.map(l => [l.productId, l]));
  const productMedia = [...products]
    .sort((a, b) => Number(!!listingMap[b.id]) - Number(!!listingMap[a.id]) || (b.salesCount || 0) - (a.salesCount || 0))
    .slice(0, 12)
    .map(p => {
      const imgs = parseArr(p.imagesJson).filter((u: any) => u && u !== PLACEHOLDER);
      const cover = imgs[0] || (p.imageUrl && p.imageUrl !== PLACEHOLDER ? p.imageUrl : "");
      // 代理店铺产品专属链接格式（与店铺 ProductCard 一致）：/produto/{slug}?loja={代理slug}[&preco=售价]
      const link = `${site}/produto/${p.slug}?loja=${agent.slug}${listingMap[p.id] ? `&preco=${listingMap[p.id].sellPrice}` : ""}`;
      return { ...p, cover, imgs, link, listed: !!listingMap[p.id] };
    });
  const hasListed = productMedia.some(p => p.listed);

  // 批量下载清单：素材库媒体 + 商品图/视频（去重）
  const batchItems = Array.from(new Map([
    ...materials.filter(m => m.mediaUrl).map(m => [m.mediaUrl!, { url: m.mediaUrl!, label: `${zh ? m.titleZh : m.titlePt}（${typeLabel(m.type, zh)}）` }] as const),
    ...productMedia.flatMap(p => [
      ...(p.cover ? [[p.cover, { url: p.cover, label: `${zh ? p.nameZh : p.namePt}（${zh ? "商品图" : "foto"}）` }] as const] : []),
      ...(p.videoUrl ? [[p.videoUrl, { url: p.videoUrl, label: `${zh ? p.nameZh : p.namePt}（${zh ? "商品视频" : "vídeo"}）` }] as const] : []),
    ]),
  ]).values()).slice(0, 40);

  const btn = "inline-flex items-center gap-1.5 text-sm border border-neutral-300 rounded-full px-3 py-1.5 bg-white font-bold";
  return (
    <div className="space-y-5 max-w-full overflow-x-hidden">
      <div>
        <h1 className="text-2xl font-black">{zh ? "营销素材中心" : "Materiais de divulgação"}</h1>
        <p className="text-sm text-neutral-500 mt-1">
          {zh ? "复制文案、下载图片视频时带上你的专属店铺链接，客户下单自动归到你的店铺。"
              : "Copie textos e baixe fotos/vídeos com o link da sua loja; os pedidos são atribuídos a você."}
        </p>
      </div>

      {/* 专属链接卡：店铺链接 / 二维码 / 分享海报 / WhatsApp */}
      <section className="rounded-2xl bg-neutral-900 text-white p-4 sm:p-5">
        <div className="flex flex-wrap gap-4 items-start">
          <div className="flex-1 min-w-[220px] space-y-3">
            <div className="font-black flex items-center gap-2 text-gold">{I.link}{zh ? "我的专属店铺链接" : "Link da minha loja"}</div>
            <div className="break-all text-sm bg-white/10 rounded-xl px-3 py-2.5 font-bold">{storeLink}</div>
            <div className="flex gap-2 flex-wrap">
              <CopyBtn text={storeLink} label={zh ? "复制店铺链接" : "Copiar link"} />
              <Link href={`/loja/${agent.slug}/poster`} target="_blank" className="text-sm border border-white/40 rounded-full px-3 py-1 font-bold">
                {zh ? "分享海报" : "Cartaz de divulgação"}</Link>
              <a href={waShare(`${agent.storeName} — ${zh ? "看看我的店铺" : "Conheça minha loja"}: ${storeLink}`)}
                target="_blank" rel="noreferrer" className="text-sm bg-green-600 text-white font-bold rounded-full px-3 py-1">
                WhatsApp {zh ? "分享店铺" : "compartilhar"}</a>
            </div>
            <p className="text-xs text-neutral-400">
              {zh ? "把链接或二维码发到 WhatsApp / Instagram / TikTok，客户从你的链接下单，佣金归你。"
                  : "Envie o link ou o QR code no WhatsApp / Instagram / TikTok; quem comprar pelo seu link gera comissão para você."}
            </p>
          </div>
          <div className="text-center shrink-0 mx-auto sm:mx-0">
            {/* 二维码由 api.qrserver 按店铺链接实时生成 */}
            <img src={qrUrl} alt={zh ? "店铺链接二维码" : "QR code da loja"} width={132} height={132}
              className="rounded-xl bg-white p-1.5 w-[132px] h-[132px]" />
            <a href={qrUrl} download target="_blank" rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs border border-white/40 rounded-full px-3 py-1 font-bold">
              {I.download}{zh ? "下载二维码" : "Baixar QR code"}</a>
          </div>
        </div>
      </section>

      <AiPromo products={sanitizeForAgent(products.map(p => ({ id: p.id, nameZh: p.nameZh, namePt: p.namePt })), agent.level)} zh={zh} />

      {/* 分类 tab（searchParams type） */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map(t => (
          <Link key={t.key} href={t.key === "all" ? "/agent/materiais" : `/agent/materiais?type=${t.key}`}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border ${tab === t.key ? "bg-neutral-900 text-white border-neutral-900" : "bg-white text-neutral-700 border-neutral-300"}`}>
            {zh ? t.zh : t.pt}
            <span className="opacity-60 font-normal"> {materials.filter(m => matchTab(m, t.key)).length}</span>
          </Link>))}
      </div>
      {tab === "whatsapp" && (
        <p className="text-xs text-neutral-500 -mt-3">
          {zh ? "WhatsApp 话术来自素材库文案：点「一键转发」打开 WhatsApp，选联系人/群即可发送（已带你的店铺链接）。"
              : "Textos prontos para WhatsApp: toque em compartilhar, escolha o contato/grupo e envie (já com o link da sua loja)."}</p>)}

      {/* 素材库真实素材 */}
      {shown.length > 0 ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {shown.map(m => {
            const copyPt = m.contentPt || m.contentZh || "";
            const copyMain = zh ? (m.contentZh || m.contentPt) : copyPt;
            return (
            <div key={m.id} className="border border-neutral-200 rounded-2xl p-4 bg-white text-sm space-y-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <b className="flex-1 min-w-0 break-words">{zh ? m.titleZh : m.titlePt}</b>
                {m.dailyPick && <span className="bg-gold text-black text-xs font-bold px-2 py-0.5 rounded-full">{zh ? "每日推品" : "Destaque do dia"}</span>}
                <span className="text-xs text-neutral-400 border border-neutral-200 rounded-full px-2 py-0.5">{typeLabel(m.type, zh)}</span>
              </div>
              {m.mediaUrl && (m.type === "video"
                ? <video src={m.mediaUrl} controls playsInline className="w-full rounded-xl aspect-[9/16] max-h-80 object-cover bg-black" />
                : <img src={m.mediaUrl} alt={zh ? m.titleZh : m.titlePt} className="w-full rounded-xl aspect-square object-cover bg-cream" />)}
              {copyMain && <p className="text-neutral-600 whitespace-pre-line break-words">{copyMain}</p>}
              {zh && m.contentPt && m.contentZh && (
                <p className="text-neutral-400 whitespace-pre-line break-words text-xs border-t border-neutral-100 pt-2">
                  <span className="font-bold">{zh ? "葡语版（发客户用）：" : ""}</span>{m.contentPt}</p>)}
              <div className="flex gap-2 flex-wrap">
                {(copyPt || copyMain) && <CopyBtn text={`${copyPt || copyMain}\n${storeLink}`} label={zh ? "复制葡语文案+店铺链接" : "Copiar texto + link"} />}
                {m.mediaUrl && <a href={m.mediaUrl} download target="_blank" rel="noreferrer" className={btn}>{I.download}{zh ? "下载素材" : "Baixar"}</a>}
                <a href={waShare(`${copyPt || copyMain} ${storeLink}`.trim())} target="_blank" rel="noreferrer"
                  className="text-sm bg-green-600 text-white font-bold rounded-full px-3 py-1.5">
                  WhatsApp {zh ? "一键转发" : "compartilhar"}</a>
              </div>
            </div>); })}
        </div>
      ) : (
        <div className="border border-dashed border-neutral-300 rounded-2xl p-8 text-center text-sm text-neutral-500 space-y-1">
          <p className="font-bold text-neutral-700">{zh ? "这个分类暂时没有素材" : "Sem materiais nesta categoria"}</p>
          <p>{zh ? "素材由商家在后台素材库添加（图片/视频/葡语文案），添加后会自动出现在这里；这里不会放假素材。"
                  : "Os materiais são adicionados pela loja no painel e aparecem aqui automaticamente."}</p>
          <p>{zh ? "可以先用下方商品素材和文案生成，配上你的店铺链接推广。" : "Use os materiais de produtos abaixo com o link da sua loja."}</p>
        </div>)}

      {/* 商品素材区 */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-black">{zh ? "商品素材" : "Materiais dos produtos"}</h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            {hasListed
              ? (zh ? "优先展示你已铺货产品的真实图片/视频，可下载或复制产品专属链接推广。"
                    : "Fotos e vídeos reais dos produtos da sua loja primeiro.")
              : (zh ? "你还没有铺货，先展示热销产品的真实图片/视频；去选品市场一键铺货后，这里优先展示你的产品。"
                    : "Você ainda não adicionou produtos; mostrando os mais vendidos. Adicione na vitrine de produtos.")}
          </p>
        </div>
        {productMedia.length > 0 ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {productMedia.map(p => (
              <div key={p.id} className="border border-neutral-200 rounded-2xl bg-white overflow-hidden flex flex-col min-w-0">
                <div className="relative aspect-square bg-cream">
                  {p.cover
                    ? <img src={p.cover} alt={zh ? p.nameZh : p.namePt} className="w-full h-full object-cover" />
                    : <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-neutral-400">{I.image}
                        <span className="text-[11px]">{zh ? "暂无图片" : "Sem imagem"}</span></div>}
                  {p.listed && <span className="absolute top-1.5 right-1.5 bg-green-700 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">{zh ? "已铺货" : "Na loja"}</span>}
                  {!p.videoUrl && <span className="absolute bottom-1.5 right-1.5 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded-full">{zh ? "无视频" : "Sem vídeo"}</span>}
                </div>
                <div className="p-2.5 text-xs space-y-2 flex-1 flex flex-col min-w-0">
                  <div className="font-bold leading-snug line-clamp-2 min-h-[2.2em] break-words">{zh ? p.nameZh : p.namePt}</div>
                  {p.videoUrl && <video src={p.videoUrl} controls playsInline preload="metadata"
                    className="w-full rounded-xl aspect-[9/16] max-h-56 object-cover bg-black" />}
                  <div className="flex gap-1.5 flex-wrap mt-auto">
                    {p.cover && <a href={p.cover} download target="_blank" rel="noreferrer" className={btn + " !px-2.5 !py-1 !text-xs"}>{I.download}{zh ? "下载图" : "Foto"}</a>}
                    {p.videoUrl && <a href={p.videoUrl} download target="_blank" rel="noreferrer" className={btn + " !px-2.5 !py-1 !text-xs"}>{I.download}{zh ? "下载视频" : "Vídeo"}</a>}
                    <CopyBtn text={`${p.namePt}\n${p.link}`} label={zh ? "复制产品链接" : "Copiar link do produto"} />
                    <a href={waShare(`${p.namePt} ${p.link}`)} target="_blank" rel="noreferrer"
                      className="text-xs bg-green-600 text-white font-bold rounded-full px-2.5 py-1.5">WhatsApp</a>
                  </div>
                </div>
              </div>))}
          </div>
        ) : (
          <p className="text-sm text-neutral-400 border border-dashed border-neutral-300 rounded-2xl p-6 text-center">
            {zh ? "暂无上架产品素材，商家上架产品并上传图片/视频后显示。" : "Sem produtos ativos com materiais ainda."}</p>)}
      </section>

      <BatchDownload items={batchItems} zh={zh} />
    </div>
  );
}

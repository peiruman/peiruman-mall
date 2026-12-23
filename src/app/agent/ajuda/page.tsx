import Link from "next/link";
import { getLang } from "@/lib/i18n";
export const dynamic = "force-dynamic";
export default function Page() {
  const zh = getLang() === "zh";
  const FAQ = zh ? [
    ["怎么开始卖？", "实名认证通过 → 选品铺货改标题封面 → 绑五渠道账号 → 每日推品转发。", "/agent/produtos"],
    ["佣金什么时候能提？", "订单签收+7天退货期过后进可提现，钱包申请提现，商家审核打 Pix。", "/agent/carteira"],
    ["怎么绑自己的域名？", "独立域名页提交域名，按指引解析，商家审核后用自己域名开店。", "/agent/dominio"],
    ["不会推广怎么办？", "推广中心有每日推品、AI文案、素材一键发五渠道，照着任务做。", "/agent/marketing"],
    ["怎么让商品和别人不一样？", "素材工作室换专属封面、标题、视频，顾客记住你的店。", "/agent/estudio"]]
  : [["Como começar?", "Identidade aprovada → escolha produtos → conecte canais → divulgue todo dia.", "/agent/produtos"],
    ["Quando saco a comissão?", "7 dias após a entrega, solicite na carteira e receba via Pix.", "/agent/carteira"],
    ["Como uso meu domínio?", "Envie o domínio, configure o DNS e aguarde aprovação.", "/agent/dominio"],
    ["Não sei divulgar", "Use produto do dia, textos de IA e materiais prontos.", "/agent/marketing"],
    ["Como me diferenciar?", "Troque capa, título e vídeo no estúdio.", "/agent/estudio"]];
  return <div className="space-y-5"><h1 className="text-2xl font-black">❓ {zh ? "帮助中心" : "Ajuda"}</h1>
    <div className="grid md:grid-cols-2 gap-3">{FAQ.map(([q, a, href]) =>
      <Link key={q} href={href} className="border rounded-2xl p-5 bg-white hover:shadow-lg transition">
        <div className="font-black">{q}</div><div className="text-sm text-gray-500 mt-2">{a}</div>
        <div className="text-sm font-bold text-emerald-700 mt-3">{zh ? "去处理 →" : "Abrir →"}</div></Link>)}</div></div>;
}

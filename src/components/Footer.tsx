import Link from "next/link";
import { formatPixDiscountPercent, pixDiscountPercentFromSettings } from "@/lib/pixDiscount";
import { formatWhatsAppDisplay } from "@/lib/phone";
export default function Footer({ lang, settings }: { lang: string; settings: Record<string, string> }) {
  const zh = lang === "zh";
  const pixDiscountPercent = pixDiscountPercentFromSettings(settings);
  const placeholder = zh ? "待填写" : "A preencher";
  const companyName = settings.companyName?.trim();
  const cnpj = settings.cnpj?.trim();
  const email = settings.supportEmail?.trim();
  const whatsapp = settings.whatsapp?.trim();
  const links: [string, string][] = [
    ["/produtos", zh ? "全部产品" : "Produtos"],
    ["/produtos?ordem=novidades", zh ? "新品" : "Novidades"],
    ["/produtos?oferta=1", zh ? "优惠" : "Ofertas"],
    ["/pedido", zh ? "订单查询" : "Rastrear pedido"],
    ["/carrinho", zh ? "购物车" : "Carrinho"],
    ["/parceiros", zh ? "成为代理" : "Seja um Parceiro"],
    ["/conta?tab=register&role=agent", zh ? "注册代理" : "Quero revender"],
    ["/politicas/trocas", zh ? "7天退换（CDC）" : "Troca em até 7 dias (CDC)"],
    ["/politicas/entrega", zh ? "配送说明" : "Entrega e frete"],
    ["/politicas/privacidade", zh ? "隐私政策 LGPD" : "Privacidade (LGPD)"],
    ["/politicas/termos", zh ? "服务条款" : "Termos"],
    ["/atendimento", zh ? "客服中心" : "Atendimento"],
    ["/sobre", zh ? "关于我们" : "Sobre"],
    ["/faq", "FAQ"],
  ];
  const socials = [["Instagram", settings.instagramUrl], ["Facebook", settings.facebookUrl], ["TikTok", settings.tiktokUrl]]
    .filter(([, url]) => url) as [string, string][];
  return (
    <footer className="bg-black text-white mt-0 sm:mt-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 text-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <img src={settings.logoUrl || "/logo-white.png"} alt="PEIRUMAN" className="h-9 w-auto" />
          <p className="text-white/60 text-xs">{settings.footerText || (zh ? "巴西本土品牌，品质与时尚。" : "Marca brasileira, qualidade e estilo.")}</p>
          <span className="text-xs text-white/50 ml-auto">{pixDiscountPercent > 0 ? (zh ? `Pix减${formatPixDiscountPercent(pixDiscountPercent)}%` : `${formatPixDiscountPercent(pixDiscountPercent)}% OFF no Pix`) : "Pix"} · {zh ? "信用卡至12期" : "Cartão até 12x"} · Boleto · Mercado Pago</span>
        </div>
        <nav className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/70">
          {links.map(([href, label]) => <Link key={href + label} href={href} className="hover:text-white">{label}</Link>)}
          {socials.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer" className="hover:text-white">{name}</a>)}
        </nav>
        <p className="mt-5 pt-4 border-t border-white/10 text-xs text-white/50 flex flex-wrap gap-x-2 gap-y-1">
          <span>{companyName || `PEIRUMAN (${placeholder})`}</span><span>·</span>
          <span>CNPJ {cnpj || placeholder}</span><span>·</span>
          <span>{email ? <a className="underline" href={`mailto:${email}`}>{email}</a> : `${zh ? "邮箱" : "E-mail"} ${placeholder}`}</span><span>·</span>
          <span>WhatsApp {whatsapp ? <a className="underline" href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{formatWhatsAppDisplay(whatsapp)}</a> : placeholder}</span>
          <span className="ml-auto">© {new Date().getFullYear()} PEIRUMAN · peiruman.com.br</span>
        </p>
      </div>
      {/* 手机底部导航留白由 globals.css body padding-bottom 统一处理 */}
    </footer>
  );
}

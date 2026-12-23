import Link from "next/link";
import { getLang } from "@/lib/i18n";
export default function NotFound() {
  const zh = getLang() === "zh";
  return <div className="max-w-2xl mx-auto px-4 py-20 text-center">
    <div className="text-7xl font-black text-brand">404</div>
    <h1 className="mt-4 text-2xl font-black">{zh ? "页面不存在" : "Página não encontrada"}</h1>
    <p className="mt-2 text-gray-500">{zh ? "链接可能已失效，回到首页继续逛。" : "O link pode ter expirado. Volte para a loja."}</p>
    <div className="mt-6 flex gap-3 justify-center flex-wrap">
      <Link href="/" className="bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "回首页" : "Início"}</Link>
      <Link href="/produtos" className="border font-bold px-6 py-3 rounded-full">{zh ? "全部产品" : "Produtos"}</Link>
      <Link href="/atendimento" className="border font-bold px-6 py-3 rounded-full">{zh ? "联系客服" : "Atendimento"}</Link>
    </div></div>;
}

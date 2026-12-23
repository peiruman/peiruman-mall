import { getLang } from "@/lib/i18n";
export default function Maintenance() {
  const zh = getLang() === "zh";
  return <div className="max-w-2xl mx-auto px-4 py-20 text-center">
    <div className="text-6xl">🛠️</div>
    <h1 className="mt-4 text-3xl font-black">{zh ? "店铺维护中" : "Loja em manutenção"}</h1>
    <p className="mt-2 text-gray-500">{zh ? "我们正在升级，很快回来。已下单顾客可通过客服查询订单。" : "Estamos melhorando a loja e voltamos já. Pedidos feitos podem ser consultados com o suporte."}</p>
  </div>;
}

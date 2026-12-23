import Link from "next/link";
export const dynamic = "force-dynamic";
const FAQ = [
  ["上线前要配什么？", "域名绑定 → 支付与收款填 Mercado Pago 密钥 → 企业/CNPJ 信息 → 真实产品价格库存 → 测试一单全流程。", "/admin/dominio"],
  ["代理出单钱怎么走？", "消费者付款进你的收款账户，系统记佣金，签收+7天后代理可提现，你审核打 Pix。", "/admin/financeiro"],
  ["订单怎么发货？", "订单流水线：开票 → 打印100×150面单 → 发货填单号，每阶段可批量。", "/admin/pedidos"],
  ["怎么加新类目并上首页？", "类目管理新增（如户外），首页装修添加类目栏目调用即可。", "/admin/categorias"],
  ["退货怎么处理？", "退货售后看原因与类型（仅退款/退货退款），确认退款弹窗核对去向金额。", "/admin/devolucoes"],
  ["违规词在哪里维护？", "合规页维护中葡词库，商品/代理文案发布前自动检测拦截。", "/admin/conformidade"]];
export default function Page() {
  return <div className="space-y-5"><h1 className="text-2xl font-black">❓ 帮助中心</h1>
    <div className="grid md:grid-cols-2 gap-3">{FAQ.map(([q, a, href]) =>
      <Link key={q} href={href} className="border rounded-2xl p-5 bg-white hover:shadow-lg transition">
        <div className="font-black">{q}</div><div className="text-sm text-gray-500 mt-2">{a}</div>
        <div className="text-sm font-bold text-emerald-700 mt-3">去处理 →</div></Link>)}</div></div>;
}

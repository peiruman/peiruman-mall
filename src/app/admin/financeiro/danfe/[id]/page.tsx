import PrintBtn from "@/components/PrintBtn";
import { db } from "@/lib/db";
import { brl, parseJson } from "@/lib/utils";
import { requirePermission } from "@/lib/adminGuard";
export const dynamic = "force-dynamic";
// DANFE 打印页（演示发票带水印标注）
export default async function Danfe({ params }: any) {
  await requirePermission("finance"); // 服务端权限守卫：无 finance 权限不查数据、跳回看板
  const inv = await db.invoice.findUnique({ where: { id: params.id }, include: { order: true } });
  if (!inv) return <div className="p-8">Nota não encontrada</div>;
  const items = parseJson(inv.itemsJson, [] as any[]);
  return (
    <div className="max-w-3xl mx-auto bg-white border-2 border-black p-6 text-sm print:border-0">
      {inv.demo && <div className="bg-amber-100 border border-amber-400 text-amber-900 font-black text-center py-2 mb-4">
        DEMONSTRAÇÃO — SEM VALOR FISCAL / 演示发票，无税务效力</div>}
      <div className="flex justify-between border-b-2 border-black pb-3">
        <div><div className="text-2xl font-black">DANFE</div><div>Documento Auxiliar da Nota Fiscal Eletrônica</div></div>
        <div className="text-right"><div>NF-e Nº <b>{inv.number}</b> Série {inv.series}</div>
          <div>Status: {inv.status}</div><div>Emissão: {inv.issuedAt ? new Date(inv.issuedAt).toLocaleString("pt-BR") : "-"}</div></div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4 py-4 border-b">
        <div><div className="font-black">EMITENTE</div><div>{inv.issuerName}</div><div>CNPJ: {inv.issuerCnpj || "-"}</div>
          <div>{inv.issuerType === "agent" ? "代理 CNPJ 开票" : "总部开票"}</div></div>
        <div><div className="font-black">DESTINATÁRIO</div><div>{inv.customerName}</div><div>CPF/CNPJ: {inv.customerDocument || "-"}</div>
          <div>Pedido: {inv.order.code}</div></div>
      </div>
      <table className="w-full mt-4"><thead><tr className="text-left border-b">
        <th className="py-2">Produto</th><th>NCM</th><th>CFOP</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr></thead>
        <tbody>{items.map((i: any, idx: number) => (
          <tr key={idx} className="border-b"><td className="py-2">{i.name}{i.variantName ? ` (${i.variantName})` : ""}</td>
            <td>{i.ncm}</td><td>{i.cfop}</td><td>{i.qty}</td><td>{brl(i.unitPrice)}</td><td>{brl(i.total)}</td></tr>))}</tbody></table>
      <div className="flex justify-between font-black text-lg pt-4"><span>VALOR TOTAL</span><span>{brl(inv.amount)}</span></div>
      {inv.accessKey && <div className="mt-3 text-xs break-all">Chave de acesso: {inv.accessKey}</div>}
      {inv.correctionNote && <div className="mt-2 text-xs">Correção: {inv.correctionNote}</div>}
      <PrintBtn />
    </div>
  );
}

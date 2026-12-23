"use client";
// NF-e 发票管理：手动开票（总部/代理CNPJ）/取消/更正/DANFE/XML
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "./AdminUI";
import { brl } from "@/lib/utils";

export default function InvoiceManager({ orders, invoices, configured, env }: any) {
  const router = useRouter(); const [msg, setMsg] = useState(""); const [note, setNote] = useState("");
  const invoicedOrderIds = new Set(invoices.filter((i: any) => i.status === "issued").map((i: any) => i.orderId));
  return (
    <section className="border rounded-2xl bg-cream p-4 space-y-3 text-sm">
      <div><h2 className="font-black text-lg">🧾 NF-e 电子发票</h2>
        <p className="text-gray-500">{configured
          ? `Focus NFe 正式开票已配置（${env === "production" ? "生产环境" : "测试环境"}），点开票经 SEFAZ 授权，失败显示原始错误`
          : "⚠️ 未配置 Focus NFe Token/开票 CNPJ：当前为演示开票，发票明确标注无税务效力。在系统设置「NF-e 开票」填 Focus NFe Token 后即正式开票。"}</p>
        <p className="text-gray-500">模式：个人代理代发=总部开 NF-e 给消费者+佣金 RPA 凭证；公司代理可选代理 CNPJ 开票或总部代开，订单记录开票主体。</p></div>
      {msg && <p className="text-green-800 bg-green-50 border border-green-200 rounded-xl px-3 py-2">{msg}</p>}
      <div className="space-y-2">
        <div className="font-bold">待开票订单（已付款）</div>
        {orders.filter((o: any) => !invoicedOrderIds.has(o.id)).map((o: any) => (
          <div key={o.id} className="border rounded-2xl bg-white p-3 flex flex-wrap gap-2 items-center">
            <span className="flex-1"><b>{o.code}</b> · {o.customerName} · {brl(o.total)} · {o.agentSlug ? `代理 ${o.agentSlug}` : "自营"}</span>
            <button className="bg-brand text-white font-bold rounded-full px-4 py-1.5" onClick={async () => {
              const d = await callApi("/api/admin", { action: "invoice.issue", orderId: o.id, issuerType: "headquarters" });
              if (d.ok) { setMsg(d.invoice.status === "pending" ? "NF-e 已提交 SEFAZ 授权处理中，稍后刷新查看" : `NF-e ${d.invoice.number} 已开${d.invoice.demo ? "（演示）" : ""}`); router.refresh(); } }}>总部开票</button>
            {o.agentSlug && <button className="border rounded-full px-4 py-1.5 font-bold bg-white" onClick={async () => {
              const d = await callApi("/api/admin", { action: "invoice.issue", orderId: o.id, issuerType: "agent" });
              if (d.ok) { setMsg(`代理CNPJ开票 NF-e ${d.invoice.number}`); router.refresh(); } }}>代理CNPJ开票</button>}
          </div>))}
        {orders.every((o: any) => invoicedOrderIds.has(o.id)) && <p className="text-gray-400">暂无待开票订单</p>}
      </div>
      <div className="space-y-2">
        <div className="font-bold">发票列表</div>
        {invoices.map((i: any) => (
          <div key={i.id} className="border rounded-2xl bg-white p-3 flex flex-wrap gap-2 items-center">
            <span className="flex-1"><b>NF-e {i.number}</b>{i.demo && <span className="ml-1 bg-amber-100 text-amber-800 text-xs font-bold px-2 py-0.5 rounded-full">演示</span>}
              {" "}· 订单 {i.order?.code} · {i.customerName} · {brl(i.amount)} · {i.issuerType === "agent" ? `代理开票 ${i.issuerCnpj || ""}` : "总部开票"} · CFOP {i.cfop} · {({ issued: "已开票", pending: "处理中", cancelled: "已取消", cancel_failed: "⚠️取消失败", cancel_overdue: "⚠️超24h窗口待退货发票", failed: "开票失败", corrected: "已更正" } as any)[i.status] || i.status}
              {i.correctionNote && <span className="text-gray-500"> · {i.correctionNote}</span>}</span>
            <a className="border rounded-full px-3 py-1.5 font-bold bg-white" href={`/admin/financeiro/danfe/${i.id}`} target="_blank" rel="noreferrer">DANFE</a>
            <a className="border rounded-full px-3 py-1.5 font-bold bg-white" href={`/api/admin/invoice-xml?id=${i.id}`}>XML导出</a>
            {["issued", "cancel_failed", "cancel_overdue"].includes(i.status) && <>
              <input value={note} onChange={e => setNote(e.target.value)} placeholder="更正说明" className="border rounded-full px-3 py-1.5" />
              <button className="border rounded-full px-3 py-1.5 bg-white" onClick={async () => {
                const d = await callApi("/api/admin", { action: "invoice.correct", id: i.id, note });
                if (d.ok) { setMsg("已更正留档"); router.refresh(); } }}>更正</button>
              <button className="border border-red-300 text-red-600 rounded-full px-3 py-1.5 bg-white" onClick={async () => {
                if (!confirm("确认取消发票？")) return;
                const d = await callApi("/api/admin", { action: "invoice.cancel", id: i.id });
                if (d.ok) { setMsg("发票已取消"); router.refresh(); } else setMsg(d.error || "取消失败"); }}>{i.status === "issued" ? "取消发票" : "重试取消发票"}</button></>}
          </div>))}
        {invoices.length === 0 && <p className="text-gray-400">暂无发票</p>}
      </div>
    </section>
  );
}

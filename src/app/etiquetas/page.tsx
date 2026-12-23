import { redirect } from "next/navigation";
import { db, getSettings } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { code128Svg } from "@/lib/barcode";
export const dynamic = "force-dynamic";

// 热敏面单打印页：100mm x 150mm 标准电商标签尺寸，一单一张，自动弹出打印
const CARRIER_LABEL: Record<string, string> = {
  correios: "Correios 巴西邮政", jadlog: "Jadlog", loggi: "Loggi", total: "Total Express", azul: "Azul Cargo Express", kangu: "Kangu", outra: "Transportadora",
};

export default async function LabelsPage({ searchParams }: { searchParams: any }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") redirect("/conta");
  const ids = String(searchParams.ids || "").split(",").map((x: string) => x.trim()).filter(Boolean).slice(0, 500);
  const [orders, settings] = await Promise.all([
    ids.length ? db.order.findMany({ where: { id: { in: ids } }, include: { items: true, invoices: { where: { status: { in: ["issued", "corrected"] } }, select: { number: true, demo: true } } } }) : Promise.resolve([]),
    getSettings().catch(() => ({} as Record<string, string>)),
  ]);
  const ordered = ids.map(id => orders.find(o => o.id === id)).filter(Boolean) as typeof orders;
  const sender = settings.companyName || settings.storeName || "PEIRUMAN";
  const senderAddr = settings.companyAddress || "";
  return (
    <div>
      <style>{`
        @page { size: 100mm 150mm; margin: 0; }
        @media print {
          body { margin: 0 !important; }
          .no-print { display: none !important; }
          .label { box-shadow: none !important; margin: 0 !important; }
        }
        .label { width: 100mm; height: 150mm; padding: 5mm; box-sizing: border-box; overflow: hidden;
          font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff;
          page-break-after: always; break-after: page; margin: 0 auto 8mm; box-shadow: 0 0 0 1px #ccc; }
        .label:last-child { page-break-after: auto; break-after: auto; }
      `}</style>
      <div className="no-print" style={{ textAlign: "center", padding: 16, fontFamily: "sans-serif" }}>
        <b>面单 {ordered.length} 张 · 100mm × 150mm 热敏标签</b>
        <span style={{ color: "#666" }}>（打印时纸张选 100×150mm，边距无，缩放 100%）</span>
        <button id="printBtn" style={{ marginLeft: 12, background: "rgb(var(--pm-brand-mid))", color: "#fff", border: 0, borderRadius: 999, padding: "8px 20px", fontWeight: 700, cursor: "pointer" }}>打印面单</button>
      </div>
      {ordered.length === 0 && <p style={{ textAlign: "center", fontFamily: "sans-serif" }}>没有可打印的订单 / Nenhum pedido para imprimir.</p>}
      {ordered.map(o => {
        const a = JSON.parse(o.addressJson || "{}");
        const inv = o.invoices[0];
        const qty = o.items.reduce((s, i) => s + i.qty, 0);
        return (
          <div className="label" key={o.id}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2.5px solid #000", paddingBottom: "2mm" }}>
              <div>
                <div style={{ fontSize: "17pt", fontWeight: 900, letterSpacing: 0.5 }}>{sender}</div>
                {senderAddr && <div style={{ fontSize: "7.5pt", color: "#333" }}>{senderAddr}</div>}
                <div style={{ fontSize: "8pt", fontWeight: 700 }}>{o.agentSlug ? `代发 Revendedor: ${o.agentSlug}` : "自营 Loja oficial"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "11pt", fontWeight: 900 }}>{CARRIER_LABEL[o.carrier || "correios"] || o.carrier}</div>
                <div style={{ fontSize: "8pt" }}>{inv ? `NF-e ${inv.number}${inv.demo ? " (演示)" : ""}` : "Sem NF-e / 未开票"}</div>
                <div style={{ fontSize: "8pt" }}>{new Date(o.createdAt).toLocaleDateString("pt-BR")}</div>
              </div>
            </div>

            <div style={{ marginTop: "3mm" }}>
              <div style={{ fontSize: "8pt", fontWeight: 700, color: "#444" }}>DESTINATÁRIO 收件人</div>
              <div style={{ fontSize: "15pt", fontWeight: 900, lineHeight: 1.15 }}>{o.customerName}</div>
              <div style={{ fontSize: "10.5pt", lineHeight: 1.35, marginTop: "1mm" }}>
                {a.street}, {a.number}{a.complement ? ` - ${a.complement}` : ""}<br />
                {a.district} · {a.city}/{a.uf}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: "2mm" }}>
                <div style={{ fontSize: "16pt", fontWeight: 900 }}>CEP {a.cep}</div>
                {o.customerPhone && <div style={{ fontSize: "10pt", fontWeight: 700 }}>{o.customerPhone}</div>}
              </div>
            </div>

            <div style={{ marginTop: "3mm", borderTop: "1.5px dashed #000", paddingTop: "2.5mm" }}>
              <div dangerouslySetInnerHTML={{ __html: code128Svg(o.trackingCode || o.code, 15) }} />
              <div style={{ textAlign: "center", fontSize: "11pt", fontWeight: 800, letterSpacing: 1.5, marginTop: "1mm" }}>
                {o.trackingCode || o.code}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "9pt", fontWeight: 700 }}>
                <span>Pedido 订单号: {o.code}</span>
                <span>{qty} item(ns) 件</span>
              </div>
            </div>

            <div style={{ marginTop: "3mm", borderTop: "1.5px dashed #000", paddingTop: "2.5mm", fontSize: "9pt", lineHeight: 1.45 }}>
              <div style={{ fontWeight: 800, fontSize: "8pt", color: "#444" }}>CONTEÚDO 商品摘要</div>
              {o.items.slice(0, 6).map(i => (
                <div key={i.id} style={{ display: "flex", justifyContent: "space-between", gap: "3mm" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {i.qty}x {i.name}{i.variantName ? ` (${i.variantName})` : ""}
                  </span>
                  {i.skuCode && <span style={{ fontWeight: 700 }}>{i.skuCode}</span>}
                </div>
              ))}
              {o.items.length > 6 && <div>+ {o.items.length - 6} item(ns)…</div>}
            </div>

            <div style={{ marginTop: "3mm", borderTop: "2.5px solid #000", paddingTop: "2mm", display: "flex", justifyContent: "space-between", fontSize: "8pt", color: "#333" }}>
              <span>{sender} · {o.paymentMethod.toUpperCase()}{o.installments > 1 ? ` ${o.installments}x` : ""}</span>
              <span>100 × 150 mm</span>
            </div>
          </div>
        );
      })}
      <script dangerouslySetInnerHTML={{ __html: `
        document.getElementById('printBtn')?.addEventListener('click', () => window.print());
        if (new URLSearchParams(location.search).get('auto') !== '0') setTimeout(() => window.print(), 600);
      ` }} />
    </div>
  );
}

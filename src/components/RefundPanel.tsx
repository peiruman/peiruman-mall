"use client";
// 傻瓜式退款界面（订单详情 / 退货售后共用）：只看三态 + 一个大按钮，技术细节折叠。
// 状态：未退款 / 退款中 / 已退款到账。失败只说一句话 + 重试。退款逻辑不在这里，只调调用方传入的 onConfirm。
import { brl } from "@/lib/utils";

export type RefundState = "none" | "processing" | "done";

// 由 MP 退款ID/状态推三态：有退款ID且未失败=已到账；处理中状态=退款中；其余（含本地假标记、失败）=未退款
export function refundStateOf(o: { refundId?: string | null; status?: string | null; markedRefunded?: boolean; wallet?: boolean }): RefundState {
  const s = String(o.status || "").toLowerCase();
  if (["pending", "processing", "in_process", "refund_pending"].includes(s)) return "processing";
  if (o.wallet && o.markedRefunded) return "done";
  if (o.refundId && s !== "failed") return "done";
  return "none";
}

export function refundDestinationText(paymentMethod: string, zh: boolean, wallet = false) {
  if (wallet) return zh ? "退到客户的钱包余额" : "Crédito na carteira do cliente";
  if (paymentMethod === "pix") return zh ? "原路退回客户的 Pix 账户（通常马上到账）" : "De volta para a conta Pix do cliente (geralmente na hora)";
  if (paymentMethod === "card") return zh ? "原路退回客户的信用卡（在账单里冲正，要等几天）" : "Estorno no cartão de crédito do cliente (aparece na fatura)";
  if (paymentMethod === "boleto") return zh ? "退回客户的银行账户（Pix）" : "De volta para a conta bancária do cliente (Pix)";
  return zh ? "原路退回客户付款的账户" : "De volta para a forma de pagamento original";
}

const STATE_UI: Record<RefundState, { zh: string; pt: string; cls: string; icon: string }> = {
  none: { zh: "未退款", pt: "Não reembolsado", cls: "bg-gray-100 text-gray-700", icon: "💸" },
  processing: { zh: "退款中", pt: "Reembolso em andamento", cls: "bg-amber-100 text-amber-800", icon: "⏳" },
  done: { zh: "已退款到账", pt: "Reembolso concluído", cls: "bg-green-100 text-green-800", icon: "✅" },
};

export function RefundStatusBadge({ state, zh }: { state: RefundState; zh: boolean }) {
  const u = STATE_UI[state];
  return <span className={`font-black px-3 py-1 rounded-full text-sm ${u.cls}`}>{u.icon} {zh ? u.zh : u.pt}</span>;
}

// 技术细节折叠：退款ID / 原始状态 / 时间，默认收起
export function RefundDetails({ zh, rows }: { zh: boolean; rows: [string, string][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <details className="text-xs text-gray-400">
      <summary className="cursor-pointer select-none">{zh ? "详情（一般不用看）" : "Detalhes"}</summary>
      <div className="mt-1 space-y-0.5">
        {shown.map(([k, v]) => <div key={k}>{k}：{v}</div>)}
      </div>
    </details>
  );
}

// 确认弹窗：退多少钱、退到哪、发票怎么办，一个大确认按钮
export function RefundConfirmModal({ zh, amount, destination, invoiceNote, busy, error, onCancel, onConfirm }: {
  zh: boolean; amount: number; destination: string; invoiceNote?: string;
  busy: boolean; error?: string; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-3" onClick={() => !busy && onCancel()}>
      <div className="bg-white rounded-3xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
        <h3 className="text-xl font-black">{zh ? "退款给客户？" : "Reembolsar o cliente?"}</h3>
        <div className="mt-4 space-y-3 text-base">
          <div className="flex justify-between items-center border rounded-2xl px-4 py-3 bg-cream/60">
            <span className="text-gray-500">{zh ? "退多少钱" : "Valor"}</span>
            <b className="text-2xl text-brand">{brl(amount)}</b>
          </div>
          <div className="flex justify-between gap-3"><span className="text-gray-500 shrink-0">{zh ? "退到哪" : "Para onde"}</span>
            <b className="text-right">{destination}</b></div>
          {invoiceNote && <div className="flex justify-between gap-3"><span className="text-gray-500 shrink-0">{zh ? "发票" : "Nota fiscal"}</span>
            <b className="text-right">{invoiceNote}</b></div>}
        </div>
        {error && <p className="mt-4 text-sm font-bold text-red-700 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">
          ❌ {error}<span className="block font-normal mt-0.5">{zh ? "钱还没退，可以再点一次重试。" : "O dinheiro ainda não foi devolvido. Tente de novo."}</span></p>}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button disabled={busy} className="border rounded-full py-3.5 font-bold disabled:opacity-50" onClick={onCancel}>
            {zh ? "先不退" : "Agora não"}</button>
          <button disabled={busy} className="bg-red-600 text-white rounded-full py-3.5 font-black text-base disabled:opacity-50" onClick={onConfirm}>
            {busy ? (zh ? "退款中…" : "Reembolsando…") : (zh ? `确认退款 ${brl(amount)}` : `Confirmar ${brl(amount)}`)}</button>
        </div>
      </div>
    </div>
  );
}

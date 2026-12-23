"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callApi } from "@/components/AdminUI";
export default function WithdrawForm({ pixKey, zh }: any) {
  const router = useRouter();
  const [amount, setAmount] = useState(""); const [key, setKey] = useState(pixKey);
  return (
    <form className="border rounded-2xl p-4 bg-white flex flex-wrap gap-3 items-end" onSubmit={async e => {
      e.preventDefault();
      const d = await callApi("/api/agent", { action: "withdrawal.request", amount, pixKey: key });
      if (d.ok) { alert(zh ? "提现申请已提交，商家审核后 Pix 打款" : "Saque solicitado!"); router.refresh(); }
    }}>
      <label className="text-sm">{zh ? "提现金额 BRL" : "Valor (R$)"}<input required type="number" step="0.01" min="0.01" className="block border rounded-xl px-3 py-2 mt-1 w-36" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label className="text-sm flex-1 min-w-[180px]">Pix {zh ? "收款键" : "Chave Pix"}<input required className="block w-full border rounded-xl px-3 py-2 mt-1" value={key} onChange={e => setKey(e.target.value)} /></label>
      <button className="bg-brand text-white font-bold px-6 py-3 rounded-full">{zh ? "申请提现" : "Solicitar saque"}</button>
    </form>
  );
}

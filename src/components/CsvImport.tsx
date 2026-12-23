"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function CsvImport() {
  const router = useRouter(); const [msg, setMsg] = useState("");
  return <div className="border rounded-2xl bg-white p-4 text-sm">
    <b>批量导入产品 CSV</b>
    <p className="text-gray-500 mt-1">表头：slug,namePt,nameZh,price,agentPrice,costPrice,stock,categorySlug,imageUrl（按 slug 更新/新增，最多500行）</p>
    <input type="file" accept=".csv" className="mt-2" onChange={async e => {
      const f = e.target.files?.[0]; if (!f) return;
      const csv = await f.text();
      const d = await (await fetch("/api/admin/import-products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv }) })).json();
      setMsg(d.ok ? `新增 ${d.created} · 更新 ${d.updated}${d.errors?.length ? " · 错误：" + d.errors.join("；") : ""}` : d.error);
      if (d.ok) router.refresh();
    }} />
    {msg && <p className="mt-2 font-bold">{msg}</p>}
  </div>;
}

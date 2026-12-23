"use client";
import { useState } from "react";
// 受控折叠行：router.refresh() 后展开状态保留，页面高度不塌陷、滚动不跳
export default function ProductRow({ summary, children }: any) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)} className="border rounded-2xl bg-white">
      <summary className="px-4 py-3 cursor-pointer flex items-center gap-3 text-sm">{summary}</summary>
      <div className="p-4 border-t space-y-3">{children}</div>
    </details>
  );
}

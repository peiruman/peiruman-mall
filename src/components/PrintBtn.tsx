"use client";
export default function PrintBtn({ label = "Imprimir / 打印" }: { label?: string }) {
  return <button onClick={() => window.print()} className="mt-6 bg-black text-white font-bold px-6 py-3 rounded-full print:hidden">{label}</button>;
}

// 巴西 WhatsApp 号码展示格式化：5511999999999 → +55 (11) 99999-9999（链接仍用纯数字）
export function formatWhatsAppDisplay(value: unknown): string {
  const raw = String(value ?? "").trim();
  const d = raw.replace(/\D/g, "");
  const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (local.length === 11) return `+55 (${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `+55 (${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return raw;
}

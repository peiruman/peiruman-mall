export const RESERVED_SUBDOMAINS = new Set(["www","admin","api","loja","lojas","app","mail","blog","shop","store","peiruman","suporte","ajuda","conta","checkout","pedidos","agente","revendedor","oficial","brasil","teste","demo","static","cdn","img","images"]);
export function mainDomain() {
  try { const h = new URL(process.env.NEXT_PUBLIC_SITE_URL || "").hostname.replace(/^www\./, ""); if (h && h !== "localhost" && h !== "127.0.0.1") return h; } catch {}
  return process.env.MAIN_DOMAIN || "peiruman.com.br";
}
export function validSubdomain(v: string) {
  return /^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])?$/.test(v) && !RESERVED_SUBDOMAINS.has(v);
}

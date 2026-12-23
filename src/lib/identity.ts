// 巴西实名与代理域名校验：CPF/CNPJ 校验位、域名规范化、代理可经营判断
export type DocumentType = "cpf" | "cnpj";
export const onlyDigits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

export function validateCpf(value: unknown): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function validateCnpj(value: unknown): boolean {
  const cnpj = onlyDigits(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digit = (length: number) => {
    let sum = 0;
    let weight = length - 7;
    for (let i = 0; i < length; i++) {
      sum += Number(cnpj[i]) * weight--;
      if (weight < 2) weight = 9;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(cnpj[12]) && digit(13) === Number(cnpj[13]);
}

export function validateDocument(type: unknown, value: unknown): { ok: boolean; type?: DocumentType; digits: string; error?: string } {
  const digits = onlyDigits(value);
  const normalizedType = String(type || "").toLowerCase();
  if (normalizedType !== "cpf" && normalizedType !== "cnpj")
    return { ok: false, digits, error: "Selecione CPF ou CNPJ / 请选择 CPF 或 CNPJ" };
  const ok = normalizedType === "cpf" ? validateCpf(digits) : validateCnpj(digits);
  return ok
    ? { ok: true, type: normalizedType, digits }
    : { ok: false, type: normalizedType, digits, error: `${normalizedType.toUpperCase()} inválido, confira os dígitos / ${normalizedType.toUpperCase()} 校验位不正确` };
}

export function formatDocument(type: string | null | undefined, value: string | null | undefined) {
  const d = onlyDigits(value);
  if (type === "cpf" && d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (type === "cnpj" && d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value || "-";
}

export function normalizeDomain(value: unknown): string {
  return String(value ?? "").trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
}

export function validateDomain(value: unknown): { ok: boolean; domain: string; error?: string } {
  const domain = normalizeDomain(value);
  const reserved = ["localhost", "127.0.0.1", "peiruman.com.br", "www.peiruman.com.br"];
  const valid = domain.length >= 4 && domain.length <= 253 && domain.includes(".") &&
    domain.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) &&
    /^[a-z]{2,}$/.test(domain.split(".").pop() || "");
  if (!valid || reserved.includes(domain))
    return { ok: false, domain, error: "Domínio inválido ou reservado. Ex.: www.minhaloja.com.br / 域名格式不正确或为保留域名" };
  return { ok: true, domain };
}

export const isIdentityApproved = (agent: any) => agent?.identityStatus === "approved";
export const isFacePassed = (agent: any) => agent?.faceStatus === "passed";
export const canAgentOperate = (agent: any) => agent?.status === "approved" && isIdentityApproved(agent) && isFacePassed(agent);
export const faceLockMessage = "Verificação facial pendente: conclua a prova de vida e a comparação facial para liberar produtos e saque. / 人脸认证未通过：完成活体检测与人脸比对后才能铺货和提现。";
export const identityLockMessage = "Verificação de identidade pendente: envie CPF/CNPJ e documento para liberar produtos, loja pública e saque. / 实名未通过：请提交 CPF/CNPJ 与证件照片，通过后才能铺货、公开店铺和提现。";

// 魔数校验：不信任 data URL 声明的 MIME，解码文件头核对真实格式，防改名文件冒充证件
function magicMatches(mime: string, b64: string): boolean {
  let head: Buffer;
  try { head = Buffer.from(b64.slice(0, 64), "base64"); } catch { return false; }
  if (mime === "image/jpeg") return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (mime === "image/png") return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === "image/webp") return head.subarray(0, 4).toString() === "RIFF" && head.subarray(8, 12).toString() === "WEBP";
  if (mime === "application/pdf") return head.subarray(0, 5).toString() === "%PDF-";
  return false;
}

export function validateIdentityImage(dataUrl: unknown): { ok: boolean; mimeType?: string; error?: string } {
  const value = String(dataUrl ?? "");
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, error: "Envie foto do documento em JPG, PNG ou WebP / 请上传 JPG/PNG/WebP 证件照片" };
  const bytes = Math.floor(match[2].length * 3 / 4);
  if (bytes < 1024 || bytes > 3 * 1024 * 1024)
    return { ok: false, error: "Imagem deve ter entre 1KB e 3MB / 证件图片需在 1KB–3MB" };
  if (!magicMatches(match[1], match[2]))
    return { ok: false, error: "Arquivo inválido: conteúdo não corresponde ao formato / 文件内容与声明格式不符，请上传真实照片" };
  return { ok: true, mimeType: match[1] };
}

export function validateIdentityFile(dataUrl: unknown, allowPdf = false): { ok: boolean; mimeType?: string; error?: string } {
  const value = String(dataUrl ?? "");
  const re = allowPdf ? /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/ : /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
  const match = value.match(re);
  if (!match) return { ok: false, error: allowPdf ? "Envie JPG, PNG, WebP ou PDF / 请上传 JPG/PNG/WebP/PDF" : "Envie foto em JPG, PNG ou WebP / 请上传 JPG/PNG/WebP 照片" };
  const bytes = Math.floor(match[2].length * 3 / 4);
  if (bytes < 1024 || bytes > 5 * 1024 * 1024) return { ok: false, error: "Arquivo deve ter entre 1KB e 5MB / 文件需在 1KB–5MB" };
  if (!magicMatches(match[1], match[2]))
    return { ok: false, error: "Arquivo inválido: conteúdo não corresponde ao formato / 文件内容与声明格式不符" };
  return { ok: true, mimeType: match[1] };
}

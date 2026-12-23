// 代理申请七状态 + 分阶段权限 + 脱敏 + 中葡标签（单一事实源，页面与接口共用）
export type ApplicationState =
  | "unsubmitted" | "draft" | "reviewing" | "needs_supplement"
  | "approved" | "rejected" | "suspended";

export const APPLICATION_STATES: Record<ApplicationState, { zh: string; pt: string; tone: string }> = {
  unsubmitted:      { zh: "尚未提交", pt: "Não enviado", tone: "bg-neutral-100 text-neutral-600 border-neutral-200" },
  draft:            { zh: "草稿", pt: "Rascunho", tone: "bg-neutral-100 text-neutral-700 border-neutral-300" },
  reviewing:        { zh: "正在审核", pt: "Em análise", tone: "bg-amber-50 text-amber-800 border-amber-200" },
  needs_supplement: { zh: "需补充资料", pt: "Complemento necessário", tone: "bg-amber-50 text-amber-800 border-amber-300" },
  approved:         { zh: "已通过", pt: "Aprovado", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  rejected:         { zh: "未通过", pt: "Não aprovado", tone: "bg-red-50 text-red-700 border-red-200" },
  suspended:        { zh: "权限暂停", pt: "Acesso suspenso", tone: "bg-red-50 text-red-700 border-red-300" },
};

export function applicationState(agent: any): ApplicationState {
  if (!agent) return "unsubmitted";
  if (["frozen", "banned"].includes(agent.penaltyStatus)) return "suspended";
  const id = agent.identityStatus || "unsubmitted";
  if (id === "needs_supplement") return "needs_supplement";
  if (id === "rejected" || agent.faceStatus === "failed") return "rejected";
  if (agent.status === "approved" && id === "approved" && agent.faceStatus === "passed") return "approved";
  if (id === "pending" || id === "approved" ||
      ["pending_manual", "pending_provider"].includes(agent.faceStatus)) return "reviewing";
  if (id === "draft" || agent.applicationDraftJson) return "draft";
  return "unsubmitted";
}

export const applicationReason = (agent: any): string =>
  agent?.identityRejectReason || agent?.faceRejectReason || agent?.penaltyNote || "";

// 分阶段权限：未实名可看/可准备；正式经营动作须实名+人脸+账号三通过（服务端 needApproved 同口径）
export const STAGED_PERMISSIONS: { key: string; zh: string; pt: string; open: boolean }[] = [
  { key: "catalog", zh: "浏览代理商品库", pt: "Ver catálogo de produtos", open: true },
  { key: "rules", zh: "查看代理合作规则", pt: "Ver regras da parceria", open: true },
  { key: "earnings", zh: "了解收益计算方式", pt: "Entender o cálculo de ganhos", open: true },
  { key: "preview", zh: "预览自己的店铺", pt: "Pré-visualizar sua loja", open: true },
  { key: "draft", zh: "保存店铺装修草稿", pt: "Salvar rascunho da loja", open: true },
  { key: "listing", zh: "正式铺货", pt: "Publicar produtos", open: false },
  { key: "public", zh: "公开代理店铺", pt: "Loja pública", open: false },
  { key: "domain", zh: "绑定独立域名", pt: "Domínio próprio", open: false },
  { key: "selling", zh: "正式开展代理销售", pt: "Vender como revendedor", open: false },
  { key: "withdraw", zh: "收益提现", pt: "Sacar ganhos", open: false },
];

export function maskDocument(type: string | null | undefined, value: string | null | undefined): string {
  const d = String(value ?? "").replace(/\D/g, "");
  if (type === "cpf" && d.length === 11) return `***.${d.slice(3, 6)}.***-${d.slice(9)}`;
  if (type === "cnpj" && d.length === 14) return `**.***.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return d ? "***" : "-";
}

export const LEVEL_LABELS: Record<string, [string, string]> = {
  bronze: ["青铜代理", "Bronze"], silver: ["白银代理", "Prata"], gold: ["黄金代理", "Ouro"],
};
export const ACCOUNT_STATUS_LABELS: Record<string, [string, string]> = {
  pending: ["审核中", "Em análise"], approved: ["已开通", "Ativo"], rejected: ["未通过", "Não aprovado"],
};
export const IDENTITY_STATUS_LABELS: Record<string, [string, string]> = {
  unsubmitted: ["尚未提交", "Não enviado"], draft: ["草稿", "Rascunho"],
  pending: ["正在审核", "Em análise"], needs_supplement: ["需补充资料", "Complemento necessário"],
  approved: ["已通过", "Aprovado"], rejected: ["未通过", "Não aprovado"],
};
export const FACE_STATUS_LABELS: Record<string, [string, string]> = {
  none: ["尚未提交", "Não enviado"], pending_manual: ["人工审核中", "Em análise manual"],
  pending_provider: ["服务商校验中", "Verificação em andamento"],
  passed: ["已通过", "Aprovado"], failed: ["未通过", "Não aprovado"],
};
export const labelOf = (map: Record<string, [string, string]>, key: string, zh: boolean) =>
  map[key] ? map[key][zh ? 0 : 1] : key;

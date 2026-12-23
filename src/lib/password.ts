// 统一密码强度策略（前后端共用）：至少 8 位，且必须同时含字母和数字。
// 注册（顾客/代理）、改密、重置密码、商家子账号初始密码都走这里，太简单直接拒绝。
export const PASSWORD_RULE_PT = "Mínimo 8 caracteres, com letras e números";
export const PASSWORD_RULE_ZH = "至少8位，且必须同时包含字母和数字";

export function validatePassword(pw: unknown): { ok: boolean; error?: string } {
  const s = String(pw || "");
  if (s.length < 8)
    return { ok: false, error: `Senha muito curta: ${PASSWORD_RULE_PT} / 密码太短：${PASSWORD_RULE_ZH}` };
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s))
    return { ok: false, error: `Senha fraca: ${PASSWORD_RULE_PT} / 密码太简单：${PASSWORD_RULE_ZH}` };
  return { ok: true };
}

// 强度评分 0-4，给前端强度条用（不替代 validatePassword 的硬校验）
export function passwordStrength(pw: string): { score: number; labelPt: string; labelZh: string } {
  const s = String(pw || "");
  if (!s) return { score: 0, labelPt: "", labelZh: "" };
  let score = 0;
  if (s.length >= 8) score++;
  if (/[A-Za-z]/.test(s) && /[0-9]/.test(s)) score++;
  if (s.length >= 12) score++;
  if (/[^A-Za-z0-9]/.test(s) || (/[a-z]/.test(s) && /[A-Z]/.test(s))) score++;
  const labels: [string, string][] = [
    ["Muito fraca", "太弱"], ["Fraca", "弱"], ["Boa", "合格"], ["Forte", "强"], ["Muito forte", "很强"],
  ];
  const [labelPt, labelZh] = labels[Math.min(score, 4)];
  return { score, labelPt, labelZh };
}

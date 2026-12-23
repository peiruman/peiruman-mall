"use client";
import { passwordStrength, PASSWORD_RULE_PT, PASSWORD_RULE_ZH } from "@/lib/password";

// 密码强度条：4 格 + 规则提示。注册/改密/重置共用。
export default function PasswordStrength({ value, zh }: { value: string; zh: boolean }) {
  const { score, labelPt, labelZh } = passwordStrength(value);
  const colors = ["bg-gray-200", "bg-red-500", "bg-amber-400", "bg-green-500", "bg-green-600"];
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map(i => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${value && i <= score ? colors[score] : "bg-gray-200"}`} />
          ))}
        </div>
        {value && <span className="text-xs font-bold text-gray-500">{zh ? labelZh : labelPt}</span>}
      </div>
      <p className="text-xs text-gray-400">{zh ? PASSWORD_RULE_ZH : PASSWORD_RULE_PT}</p>
    </div>
  );
}

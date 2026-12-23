import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLang } from "@/lib/i18n";
import { ruleSettings } from "@/lib/rules";
import AgentApplyWizard from "@/components/AgentApplyWizard";
export const dynamic = "force-dynamic";
// 申请页（四页规划之二）：五步式代理申请与实名认证，与宣传页/工作台/代理专属商城分开
export default async function AgentIdentityPage() {
  const user = await getCurrentUser(); if (!user?.agentProfile) redirect("/conta?tab=login&next=/agent"); const agent = user.agentProfile;
  const zh = getLang() === "zh";
  const rules = await ruleSettings().catch(() => ({ agreementVersion: "2026-12-18" } as any));
  const safe = JSON.parse(JSON.stringify(agent));
  delete safe.pixKey; delete safe.pendingPixKey;
  delete safe.documentBlindIndex; delete safe.pixKeyBlindIndex; delete safe.pendingPixKeyBlindIndex;
  return <AgentApplyWizard zh={zh} agent={safe} agreementVersion={rules.agreementVersion} />;
}

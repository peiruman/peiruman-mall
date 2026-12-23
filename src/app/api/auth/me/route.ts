import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export async function GET() {
  const u = await getCurrentUser();
  // 证件/Pix 解密后下发本人（密文绝不下发前端）；盲索引列不下发
  const agent = u?.agentProfile ? { ...u.agentProfile,
    document: plainSensitive(u.agentProfile.document, SENSITIVE_CONTEXTS.agentDocument) || null,
    pixKey: plainSensitive(u.agentProfile.pixKey, SENSITIVE_CONTEXTS.agentPixKey) || null,
    pendingPixKey: plainSensitive(u.agentProfile.pendingPixKey, SENSITIVE_CONTEXTS.agentPixKey) || null,
    documentBlindIndex: undefined, pixKeyBlindIndex: undefined, pendingPixKeyBlindIndex: undefined } : u?.agentProfile;
  return NextResponse.json({ user: u ? { id: u.id, name: u.name, email: u.email, role: u.role, mustChangePassword: u.mustChangePassword, phone: u.phone, document: plainSensitive((u as any).document, SENSITIVE_CONTEXTS.userDocument) || null, documentType: (u as any).documentType, emailVerified: !!(u as any).emailVerifiedAt, agent } : null });
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
export async function GET() {
  const u = await getCurrentUser();
  return NextResponse.json({ user: u ? { id: u.id, name: u.name, email: u.email, role: u.role, mustChangePassword: u.mustChangePassword, phone: u.phone, document: (u as any).document, documentType: (u as any).documentType, emailVerified: !!(u as any).emailVerifiedAt, agent: u.agentProfile } : null });
}

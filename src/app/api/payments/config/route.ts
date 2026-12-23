import { NextResponse } from "next/server";
import { paymentConfig } from "@/lib/payment";
export async function GET() { const c = await paymentConfig();
  return NextResponse.json({ publicKey: c.publicKey || "", mode: c.mode, pix: c.pix, card: c.card, boleto: c.boleto, configured: c.configured }); }

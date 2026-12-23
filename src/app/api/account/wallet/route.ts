import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { onlyDigits, validateCpf, validateCnpj } from "@/lib/identity";
import { ruleSettings } from "@/lib/rules";
import { round2 } from "@/lib/money";
import { sensitivePair, plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  // 钱包只查本人：未登录 401（不再支持 ?email= 未登录查询，防枚举他人余额）；
  // 钱包流水按邮箱归属，仅邮箱已验证才合并，防冒用他人邮箱注册读其钱包。
  if (!user) return NextResponse.json({ ok: false, error: "Faça login / 请先登录" }, { status: 401 });
  const email = user.emailVerifiedAt ? user.email.toLowerCase() : null;
  const agg = email ? await db.walletTransaction.aggregate({ where: { email }, _sum: { amount: true } }) : { _sum: { amount: 0 } };
  const txs = email ? await db.walletTransaction.findMany({ where: { email }, orderBy: { createdAt: "desc" }, take: 30 }) : [];
  const withdrawals = await db.customerWithdrawal.findMany({
    where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30,
    select: { id: true, amount: true, pixKey: true, pixKeyType: true, status: true, rejectReason: true, createdAt: true, reviewedAt: true, paidAt: true },
  });
  return NextResponse.json({ ok: true, balance: round2(agg._sum.amount || 0), txs,
    withdrawals: withdrawals.map(w => ({ ...w, pixKey: plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey) })),
    hasDocument: !!user?.document, documentType: user?.documentType || null });
}

// 买家钱包提现：申请时冻结扣减余额（流水 withdrawal_hold），商家审核打款；
// 驳回/取消退回余额（withdrawal_refund），防重复提现/超额提现。
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Faça login para sacar / 请先登录再提现" }, { status: 401 });
  const b = await req.json().catch(() => ({} as any));

  if (b.action === "cancel") {
    const w = await db.customerWithdrawal.findFirst({ where: { id: String(b.id || ""), userId: user.id } });
    if (!w) return NextResponse.json({ ok: false, error: "Saque não encontrado / 提现单不存在" }, { status: 404 });
    if (w.status !== "pending") return NextResponse.json({ ok: false, error: "Só é possível cancelar saque em análise / 只有待审核的提现可以取消" }, { status: 400 });
    await db.$transaction(async (tx) => {
      const r = await tx.customerWithdrawal.updateMany({ where: { id: w.id, status: "pending" }, data: { status: "cancelled" } });
      if (r.count) await tx.walletTransaction.create({ data: { email: user.email, amount: round2(w.amount), type: "withdrawal_refund", ref: w.id,
        idempotencyKey: `withdrawal_refund:${w.id}` } });
    });
    return NextResponse.json({ ok: true });
  }

  // 新提现要求邮箱已验证：钱包按邮箱归属，未验证邮箱不得把他人钱包提走（取消提现不受限，钱退回钱包）
  if (!user.emailVerifiedAt) return NextResponse.json({ ok: false,
    error: "Confirme seu e-mail antes de sacar / 提现前请先验证邮箱（账户中心重发验证邮件）", code: "EMAIL_UNVERIFIED" }, { status: 403 });
  // 防欺诈：必须已绑定 CPF/CNPJ，且收款人证件须与账户一致
  const accountDoc = onlyDigits(plainSensitive(user.document, SENSITIVE_CONTEXTS.userDocument));
  if (!accountDoc) return NextResponse.json({ ok: false,
    error: "Vincule seu CPF/CNPJ em Informações pessoais antes de sacar / 提现前请先在个人信息绑定 CPF/CNPJ" }, { status: 400 });
  const holderDoc = onlyDigits(b.holderDocument);
  if (holderDoc !== accountDoc) return NextResponse.json({ ok: false,
    error: "O CPF/CNPJ do recebedor deve ser o mesmo da conta / 收款人 CPF/CNPJ 必须与账户绑定的一致，不能提现到他人账户" }, { status: 400 });

  const pixKeyType = String(b.pixKeyType || "cpf").toLowerCase();
  let pixKey = String(b.pixKey || "").trim();
  if (!["cpf", "cnpj", "email", "phone", "random"].includes(pixKeyType) || !pixKey)
    return NextResponse.json({ ok: false, error: "Informe a chave Pix / 请填写 Pix 密钥" }, { status: 400 });
  if (pixKeyType === "cpf" || pixKeyType === "cnpj") {
    const digits = onlyDigits(pixKey);
    const valid = pixKeyType === "cpf" ? validateCpf(digits) : validateCnpj(digits);
    if (!valid) return NextResponse.json({ ok: false, error: `${pixKeyType.toUpperCase()} inválido / ${pixKeyType.toUpperCase()} 校验位不正确` }, { status: 400 });
    // CPF/CNPJ 型 Pix 密钥必须就是账户绑定的证件，杜绝提到他人名下
    if (digits !== accountDoc) return NextResponse.json({ ok: false,
      error: "A chave Pix CPF/CNPJ deve ser a mesma vinculada à conta / Pix 密钥的 CPF/CNPJ 必须与账户绑定的一致" }, { status: 400 });
    pixKey = digits;
  } else if (pixKeyType === "email") {
    pixKey = pixKey.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pixKey))
      return NextResponse.json({ ok: false, error: "E-mail da chave Pix inválido / Pix 邮箱密钥格式不正确" }, { status: 400 });
  } else if (pixKeyType === "phone") {
    const digits = onlyDigits(pixKey);
    if (digits.length < 10 || digits.length > 13)
      return NextResponse.json({ ok: false, error: "Telefone da chave Pix inválido / Pix 手机密钥格式不正确" }, { status: 400 });
    pixKey = digits.length <= 11 ? `+55${digits}` : `+${digits}`;
  } else if (pixKey.length < 8 || pixKey.length > 77) {
    return NextResponse.json({ ok: false, error: "Chave aleatória inválida / 随机 Pix 密钥格式不正确" }, { status: 400 });
  }

  const amount = round2(Number(b.amount) || 0);
  const rules = await ruleSettings();
  const min = Math.max(1, Math.min(rules.withdrawMin || 1, 10)); // 买家退款提现门槛不高于 R$10
  if (!(amount >= min)) return NextResponse.json({ ok: false,
    error: `Saque mínimo R$ ${min.toFixed(2)} / 最低提现 R$ ${min.toFixed(2)}` }, { status: 400 });

  try {
    const w = await db.$transaction(async (tx) => {
      const agg = await tx.walletTransaction.aggregate({ where: { email: user.email }, _sum: { amount: true } });
      const balance = round2(agg._sum.amount || 0);
      if (amount > balance) throw new Error(`Saldo insuficiente. Disponível: R$ ${balance.toFixed(2)} / 钱包余额不足，可提现 R$ ${balance.toFixed(2)}`);
      const since = new Date(Date.now() - 24 * 3600e3);
      const last24 = await tx.customerWithdrawal.aggregate({
        where: { userId: user.id, createdAt: { gte: since }, status: { in: ["pending", "approved", "paid"] } }, _sum: { amount: true } });
      if ((last24._sum.amount || 0) + amount > rules.withdrawDailyLimit)
        throw new Error(`Limite de 24h: R$ ${rules.withdrawDailyLimit.toFixed(2)} / 24小时提现上限 R$ ${rules.withdrawDailyLimit.toFixed(2)}`);
      const pixPair = sensitivePair(pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey);
      const docPair = sensitivePair(accountDoc, SENSITIVE_CONTEXTS.customerWithdrawalDocument);
      const created = await tx.customerWithdrawal.create({ data: {
        userId: user.id, email: user.email, amount,
        pixKey: pixPair.cipher!, pixKeyBlindIndex: pixPair.blindIndex, pixKeyType,
        document: docPair.cipher!, documentBlindIndex: docPair.blindIndex,
        documentType: user.documentType || (accountDoc.length === 14 ? "cnpj" : "cpf") } });
      await tx.walletTransaction.create({ data: { email: user.email, amount: -amount, type: "withdrawal_hold", ref: created.id,
        idempotencyKey: `withdrawal_hold:${created.id}` } });
      return created;
    });
    return NextResponse.json({ ok: true, withdrawal: { id: w.id, amount: w.amount, status: w.status } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Erro ao solicitar saque / 提现申请失败" }, { status: 400 });
  }
}

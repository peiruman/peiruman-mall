import { NextResponse } from "next/server";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { logOp } from "@/lib/pricing";
import {
  loadTotpRecord, saveTotpRecord, deleteTotpRecord, generateTotpSecret, encryptSecret,
  decryptSecret, verifyTotp, verifyTotpOrRecovery, generateRecoveryCodes, hashRecoveryCode, otpauthUri,
} from "@/lib/totp";

// 管理员 TOTP 双重验证绑定/停用（可选启用，默认关闭）。仅 role=admin（含员工子账号，各自绑定自己的）。
// POST {action:"setup", password}    生成密钥+恢复码（明文仅此一次返回），记录为待确认（enabled=false，不影响登录）
// POST {action:"confirm", code}      输入验证器当前 6 位码确认 -> enabled=true，之后登录需验证码
// POST {action:"cancel"}             放弃待确认的绑定（仅 enabled=false 时）
// POST {action:"disable", password, code}  密码+当前验证码/恢复码 -> 删除记录，恢复仅密码登录
// GET                                本人状态 {enabled, pending, recoveryLeft, createdAt}，永不回传 secret

// 确认/停用验证码尝试限流：同用户 15 分钟内失败 5 次暂停（单实例内存计数，重启清零）
const attempts = new Map<string, { fails: number; until: number }>();
function tooMany(userId: string) {
  const a = attempts.get(userId);
  return !!a && a.fails >= 5 && a.until > Date.now();
}
function noteFail(userId: string) {
  const a = attempts.get(userId) || { fails: 0, until: 0 };
  a.fails += 1; a.until = Date.now() + 15 * 60000;
  attempts.set(userId, a);
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  if (user.role !== "admin") return { error: NextResponse.json({ error: "仅管理员可绑定双重验证" }, { status: 403 }) };
  return { user };
}

export async function GET() {
  const { user, error } = await requireAdmin();
  if (error) return error;
  const record = await loadTotpRecord(user!.id);
  return NextResponse.json({
    ok: true,
    enabled: !!record?.enabled,
    pending: !!record && !record.enabled,
    recoveryLeft: record?.recoveryHashes.length ?? 0,
    createdAt: record?.createdAt || null,
  });
}

export async function POST(req: Request) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "");
  const record = await loadTotpRecord(user!.id);

  if (action === "setup") {
    if (record?.enabled)
      return NextResponse.json({ error: "双重验证已启用。如需换手机/重置，请先停用再重新绑定。" }, { status: 400 });
    if (!verifyPassword(String(b.password || ""), user!.passwordHash))
      return NextResponse.json({ error: "密码错误" }, { status: 401 });
    const secret = generateTotpSecret();
    const recoveryCodes = generateRecoveryCodes(8);
    await saveTotpRecord(user!.id, {
      enabled: false, // 确认验证码前不生效，不会锁住登录
      secretEnc: encryptSecret(secret),
      recoveryHashes: recoveryCodes.map(c => hashRecoveryCode(user!.id, c)),
      createdAt: new Date().toISOString(),
    });
    // secret/otpauth/恢复码明文仅本次返回给本人；启用后接口永不回传
    return NextResponse.json({ ok: true, secret, otpauthUri: otpauthUri(secret, user!.email), recoveryCodes });
  }

  if (action === "confirm") {
    if (!record || record.enabled)
      return NextResponse.json({ error: "没有待确认的绑定，请先点「启用双重验证」生成密钥。" }, { status: 400 });
    if (tooMany(user!.id))
      return NextResponse.json({ error: "验证码错误次数过多，请15分钟后再试。" }, { status: 429 });
    const secret = decryptSecret(record.secretEnc);
    if (!secret || !verifyTotp(secret, b.code)) {
      noteFail(user!.id);
      return NextResponse.json({ error: "验证码不正确，请确认手机时间自动同步后，输入验证器当前显示的6位码。" }, { status: 401 });
    }
    attempts.delete(user!.id);
    record.enabled = true;
    await saveTotpRecord(user!.id, record);
    await logOp(user, "启用双重验证(TOTP)", user!.email);
    return NextResponse.json({ ok: true, enabled: true, recoveryLeft: record.recoveryHashes.length });
  }

  if (action === "cancel") {
    if (record && !record.enabled) await deleteTotpRecord(user!.id);
    return NextResponse.json({ ok: true, enabled: !!record?.enabled });
  }

  if (action === "disable") {
    if (!record?.enabled)
      return NextResponse.json({ error: "双重验证未启用，无需停用。" }, { status: 400 });
    if (tooMany(user!.id))
      return NextResponse.json({ error: "尝试次数过多，请15分钟后再试。" }, { status: 429 });
    if (!verifyPassword(String(b.password || ""), user!.passwordHash)) {
      noteFail(user!.id);
      return NextResponse.json({ error: "密码错误" }, { status: 401 });
    }
    if (!(await verifyTotpOrRecovery(user!.id, record, b.code))) {
      noteFail(user!.id);
      return NextResponse.json({ error: "验证码/恢复码不正确" }, { status: 401 });
    }
    attempts.delete(user!.id);
    await deleteTotpRecord(user!.id);
    await logOp(user, "停用双重验证(TOTP)", user!.email);
    return NextResponse.json({ ok: true, enabled: false });
  }

  return NextResponse.json({ error: "未知操作" }, { status: 400 });
}

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { csvCell } from "@/lib/csv";
import { plainSensitive, SENSITIVE_CONTEXTS } from "@/lib/fieldCrypto";
import { sumMoney } from "@/lib/money";

// Pix 打款清单 CSV 导出：代理佣金提现 + 买家钱包提现
// POST { type: "agent"|"customer"|"all", ids?: string[], status?: string, q?: string }
// ids 给定则只导出勾选的；否则按 status/搜索词导出（与后台列表筛选一致）。上限 1000 笔。
const STATUS_ZH: Record<string, string> = {
  pending: "待审核", approved: "已批准待打款", paid: "已打款", rejected: "已驳回", cancelled: "已取消",
};
const esc = csvCell; // 共用转义：含公式注入防护（见 lib/csv）

async function buildCsv(user: any, type: string, ids: string[], status: string, q: string) {
  const rows: string[][] = [["tipo", "saque_id", "solicitante", "email", "valor_brl", "pix_tipo", "chave_pix",
    "cpf_cnpj", "status", "status_zh", "solicitado_em"]];
  const kw = q.trim().toLowerCase();
  const match = (...fields: (string | null | undefined)[]) =>
    !kw || fields.some(f => String(f || "").toLowerCase().includes(kw));
  let count = 0, total = 0;
  if (type !== "customer") {
    const list = await db.withdrawal.findMany({
      where: { ...(ids.length ? { id: { in: ids } } : {}), ...(status ? { status } : {}) },
      include: { agent: { include: { user: { select: { name: true, email: true } } } } },
      orderBy: { createdAt: "asc" }, take: 1000 });
    for (const w of list) {
      const pixPlain = plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.withdrawalPixKey);
      const docPlain = plainSensitive(w.agent.document, SENSITIVE_CONTEXTS.agentDocument);
      if (!match(w.id, w.agent.storeName, w.agent.user?.email, pixPlain, docPlain)) continue;
      rows.push(["agente", w.id, w.agent.storeName, w.agent.user?.email || "", w.amount.toFixed(2), "",
        pixPlain, docPlain, w.status, STATUS_ZH[w.status] || w.status, w.createdAt.toISOString()]);
      count++; total = sumMoney([total, w.amount]);
    }
  }
  if (type !== "agent") {
    const list = await db.customerWithdrawal.findMany({
      where: { ...(ids.length ? { id: { in: ids } } : {}), ...(status ? { status } : {}) },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "asc" }, take: 1000 });
    for (const w of list) {
      const pixPlain = plainSensitive(w.pixKey, SENSITIVE_CONTEXTS.customerWithdrawalPixKey);
      const docPlain = plainSensitive(w.document, SENSITIVE_CONTEXTS.customerWithdrawalDocument);
      if (!match(w.id, w.user?.name, w.email, pixPlain, docPlain)) continue;
      rows.push(["cliente", w.id, w.user?.name || "", w.email, w.amount.toFixed(2), w.pixKeyType,
        pixPlain, docPlain, w.status, STATUS_ZH[w.status] || w.status, w.createdAt.toISOString()]);
      count++; total = sumMoney([total, w.amount]);
    }
  }
  rows.push(["TOTAL", "", `${count} saques`, "", total.toFixed(2), "", "", "", "", "", ""]);
  await logOp(user, "admin.withdrawals.export", `${type} status=${status || "all"} n=${count} R$${total.toFixed(2)}`);
  return "﻿" + rows.map(r => r.map(esc).join(";")).join("\n");
}

async function handle(type: string, ids: string[], status: string, q: string) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "finance"))
    return new Response("Sem permissão / 无财务权限", { status: 403 });
  // 打款清单含 Pix 键+CPF/CNPJ 明文：财务模块之外再要提现审核动作权限（R-A07）
  if (!hasPermission(user, "action:withdrawalReview")) {
    await logOp(user, "admin.permission.denied", "withdrawals.export need=action:withdrawalReview");
    return new Response("Sem permissão / 无「提现审核」动作权限，不能导出 Pix 打款清单", { status: 403 });
  }
  const csv = await buildCsv(user, ["agent", "customer"].includes(type) ? type : "all",
    [...new Set(ids.map(String).filter(Boolean))].slice(0, 1000),
    ["pending", "approved", "paid", "rejected", "cancelled"].includes(status) ? status : "", q || "");
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename=pix-pagamentos-${type}-${stamp}.csv` } });
}

export async function POST(req: Request) {
  try {
    const b = await req.json().catch(() => ({}));
    return await handle(String(b.type || "all"), Array.isArray(b.ids) ? b.ids : [], String(b.status || ""), String(b.q || ""));
  } catch (e) { console.error("[withdrawals-export]", e); return new Response("Erro interno / 服务器错误，请稍后再试", { status: 500 }); }
}
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    return await handle(u.searchParams.get("type") || "all", [], u.searchParams.get("status") || "", u.searchParams.get("q") || "");
  } catch (e) { console.error("[withdrawals-export]", e); return new Response("Erro interno / 服务器错误，请稍后再试", { status: 500 }); }
}

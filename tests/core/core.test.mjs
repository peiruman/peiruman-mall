// 核心功能自动化用例（真实 API + 临时库落库核对；支付为钱包全额抵扣 mock 路径，
// 不调用 Mercado Pago 真实收款/退款——真实 MP 仍须上线前人工小额验证，见交付报告）。
import assert from "node:assert";
import { PrismaClient } from "@prisma/client";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const db = new PrismaClient();
let passed = 0; const results = [];
async function t(name, fn) {
  try { await fn(); passed++; results.push(`PASS ${name}`); console.log("PASS", name); }
  catch (e) { results.push(`FAIL ${name}: ${e.message}`); console.error("FAIL", name, e.message); process.exitCode = 1; }
}
function client() {
  let cookie = "";
  return {
    async req(path, opts = {}) {
      const r = await fetch(BASE + path, { ...opts, headers: { "Content-Type": "application/json", Origin: BASE, Referer: BASE + "/", ...(cookie ? { cookie } : {}), ...(opts.headers || {}) } });
      const set = r.headers.getSetCookie?.() || [];
      for (const c of set) { const m = c.match(/pm_auth=([^;]*)/); if (m) cookie = m[1] ? `pm_auth=${m[1]}` : ""; }
      const data = await r.json().catch(() => ({}));
      return { status: r.status, data };
    },
    get cookie() { return cookie; },
  };
}
const validCpf = (seed) => {
  const base = String(seed).slice(-9).padStart(9, "1").split("").map(Number);
  const dig = (a, s) => { const v = (a.reduce((x, n, i) => x + n * (s - i), 0) * 10) % 11; return v === 10 ? 0 : v; };
  const d1 = dig(base, 10); return [...base, d1, dig([...base, d1], 11)].join("");
};
async function captcha(c) {
  const { data } = await c.req("/api/auth/captcha");
  const m = data.question.match(/(\d+)\s*([+-])\s*(\d+)/);
  return { captchaToken: data.token, captchaAnswer: String(m[2] === "+" ? +m[1] + +m[3] : +m[1] - +m[3]) };
}
const stamp = Date.now();
let customer, custEmail, custCpf, admin, agent, orderCode, product, stockBefore;

await t("登录失败拒绝 + 代理/商家登录成功", async () => {
  const bad = client();
  assert.equal((await bad.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "agente@peiruman.com.br", password: "wrong" }) })).status, 401);
  agent = client();
  const r = await agent.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "agente@peiruman.com.br", password: "agente123" }) });
  assert.equal(r.data.ok, true); assert.ok(agent.cookie);
  admin = client();
  assert.equal((await admin.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@peiruman.com.br", password: "admin123" }) })).data.ok, true);
});
await t("顾客注册（CPF+验证码）并自动登录", async () => {
  customer = client(); custEmail = `core-${stamp}@example.com`; custCpf = validCpf(stamp);
  const r = await customer.req("/api/auth/register", { method: "POST", body: JSON.stringify({
    name: "Cliente Core", email: custEmail, password: "Teste1234", phone: "11987654321",
    documentType: "cpf", document: custCpf, role: "customer", ...(await captcha(customer)) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  assert.equal((await customer.req("/api/auth/me")).data.user.role, "customer");
});
await t("代理注册+实名提交，商家审核通过", async () => {
  const c = client(); const email = `agent-${stamp}@example.com`;
  const png = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(2048)]).toString("base64");
  const r = await c.req("/api/auth/register", { method: "POST", body: JSON.stringify({
    name: "Agente Core", email, password: "Teste1234", phone: "11987654321", role: "agent",
    storeName: "Loja Core", slug: `core-${stamp}`, documentType: "cpf", document: validCpf(stamp + 7),
    identityImageData: png, identityImageName: "doc.png", ...(await captcha(c)) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  const profile = await db.agentProfile.findFirst({ where: { user: { email } } });
  assert.equal(profile.identityStatus, "pending");
  const review = await admin.req("/api/admin", { method: "POST", body: JSON.stringify({ action: "agent.identity.review", id: profile.id, status: "approved" }) });
  assert.equal(review.data.ok, true, JSON.stringify(review.data));
  assert.equal((await db.agentProfile.findUnique({ where: { id: profile.id } })).identityStatus, "approved");
});
await t("下单（钱包全额抵扣 mock 支付）+ 库存扣减 + 佣金生成", async () => {
  product = await db.product.findFirst({ where: { slug: "meia-listrada-punho" } });
  stockBefore = product.stock;
  await db.walletTransaction.create({ data: { email: custEmail, amount: 500, type: "test_credit", ref: "core-test" } });
  const r = await customer.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: product.id, qty: 1, agentSlug: "demo" }], method: "pix", walletUsed: 500,
    clientRequestId: `core-${stamp}`,
    form: { name: "Cliente Core", email: custEmail, phone: "11987654321", document: custCpf,
      cep: "01310100", street: "Av Paulista", number: "1000", district: "Bela Vista", city: "São Paulo", uf: "SP" } }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  orderCode = r.data.code;
  const order = await db.order.findUnique({ where: { code: orderCode } });
  assert.equal(order.status, "paid"); assert.equal(order.paymentStatus, "paid");
  assert.equal((await db.product.findUnique({ where: { id: product.id } })).stock, stockBefore - 1);
  const comm = await db.commission.findFirst({ where: { orderId: order.id, type: "sale" } });
  assert.ok(comm && comm.amount > 0, "佣金未生成");
});
await t("退款（钱包原路恢复）+ 佣金冲销", async () => {
  const order = await db.order.findUnique({ where: { code: orderCode } });
  const r = await admin.req("/api/admin", { method: "POST", body: JSON.stringify({ action: "order.update", id: order.id, status: "refunded" }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  const after = await db.order.findUnique({ where: { code: orderCode } });
  assert.equal(after.status, "refunded"); assert.equal(after.paymentStatus, "refunded");
  const comm = await db.commission.findFirst({ where: { orderId: order.id, type: "sale" } });
  assert.ok(["reversed", "frozen"].includes(comm.status) || comm.amount <= 0, `佣金未冲销: ${comm.status} ${comm.amount}`);
});
await t("代理提现申请 + 商家审核打款核销", async () => {
  const profile = await db.agentProfile.findFirst({ where: { slug: "demo" } });
  const anyOrder = await db.order.findFirst({ where: { agentSlug: "demo" } });
  await db.commission.create({ data: { agentId: profile.id, orderId: anyOrder.id, amount: 30, status: "available", type: "sale", note: "core-test" } });
  const r = await agent.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "withdrawal.request", amount: 10 }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  const w = await db.withdrawal.findFirst({ where: { agentId: profile.id, status: "pending" }, orderBy: { createdAt: "desc" } });
  assert.ok(w);
  for (const status of ["approved", "paid"]) {
    const rev = await admin.req("/api/admin", { method: "POST", body: JSON.stringify({ action: "withdrawal.review", id: w.id, status }) });
    assert.equal(rev.data.ok, true, JSON.stringify(rev.data));
  }
  assert.equal((await db.withdrawal.findUnique({ where: { id: w.id } })).status, "paid");
});
await t("退出当前/退出所有设备/退出后权限", async () => {
  const a = client(), b = client();
  for (const c of [a, b]) await c.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "agente@peiruman.com.br", password: "agente123" }) });
  await a.req("/api/auth/logout", { method: "POST" });
  assert.equal((await a.req("/api/auth/me")).data.user, null);
  assert.ok((await b.req("/api/auth/me")).data.user, "普通退出不应踢其他设备");
  await b.req("/api/auth/logout-all", { method: "POST", body: JSON.stringify({ includeCurrent: true }) });
  assert.equal((await b.req("/api/auth/me")).data.user, null);
  assert.equal((await b.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "withdrawal.request", amount: 10 }) })).status, 403);
});
console.log(`\n核心用例 ${passed} 通过${process.exitCode ? "，有失败" : ""}`);
await db.$disconnect();

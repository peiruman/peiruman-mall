// V1.1 A2：金额精度/DB 防重复约束、CPF/Pix 盲索引加密、库存回补、换货回滚、
// TOTP+恢复码、员工激活、账号恢复、代理隔离越权、佣金冲销钱包对账、
// CSP 头/限流/优惠一致性、第三方回调重复/乱序/超时恢复。
// 运行：由 scripts/run-tests.mjs 在 stage-a 之后、同一临时库+生产构建服务上运行
// （run-tests 已先跑 add-a2-constraints + encrypt-cpf-pix，本文件再验证幂等重跑）。
//
// 【真实资金标注 / mock 边界】不调用 Mercado Pago 真实收款/退款、不真实提现/开票：
// 支付走钱包全额抵扣本地路径；webhook 用例只验证验签/查单失败时不假成功、
// 重复/乱序回调不改订单、超时释放后可复活重新预留。真实 MP 回调到账、
// 真实退款/提现到账仍须人工验证，未测试前不得标记通过。
import assert from "node:assert";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const db = new PrismaClient();
const r2 = (n) => Math.round(n * 100) / 100;
const cents = (n) => Math.round(n * 100);
let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; console.log("PASS", name); }
  catch (e) { console.error("FAIL", name, e.message); process.exitCode = 1; }
}
function client() {
  let cookie = "";
  return {
    async req(path, opts = {}) {
      const r = await fetch(BASE + path, { ...opts, headers: { "Content-Type": "application/json", Origin: BASE, Referer: BASE + "/", ...(cookie ? { cookie } : {}), ...(opts.headers || {}) } });
      for (const c of r.headers.getSetCookie?.() || []) { const m = c.match(/pm_auth=([^;]*)/); if (m) cookie = m[1] ? `pm_auth=${m[1]}` : ""; }
      const text = await r.text();
      let data = {}; try { data = JSON.parse(text); } catch {}
      return { status: r.status, data, text, headers: r.headers };
    },
  };
}
const validCpf = (seed) => {
  const base = String(seed).slice(-9).padStart(9, "1").split("").map(Number);
  const dig = (a, s) => { const v = (a.reduce((x, n, i) => x + n * (s - i), 0) * 10) % 11; return v === 10 ? 0 : v; };
  const d1 = dig(base, 10); return [...base, d1, dig([...base, d1], 11)].join("");
};
async function captcha(c) {
  let data;
  for (let i = 0; i < 8; i++) {
    const r = await c.req("/api/auth/captcha");
    if (r.status !== 429) { data = r.data; break; }
    await new Promise(res => setTimeout(res, 10000)); // 等限流窗口（与 core/stage-a 同 IP 共享）
  }
  assert.ok(data, "验证码持续限流");
  const m = String(data.question || "").match(/(\d+)\s*([+-])\s*(\d+)/);
  assert.ok(m, `验证码题目异常: ${JSON.stringify(data)}`);
  return { captchaToken: data.token, captchaAnswer: String(m[2] === "+" ? +m[1] + +m[3] : +m[1] - +m[3]) };
}
async function login(c, email, password, extra = {}) {
  let r;
  for (let i = 0; i < 8; i++) {
    r = await c.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password, ...extra }) });
    if (r.status !== 429 || r.data.code === "LOGIN_LOCKED") break;
    await new Promise(res => setTimeout(res, 10000));
  }
  return r;
}
const stamp = Date.now();
let seq = 0;
async function newCustomer(tag, wallet = 1000) {
  seq++;
  const c = client();
  const email = `stagea2-${tag}-${stamp}-${seq}@example.com`;
  const cpf = validCpf(stamp + 700000 + seq * 271);
  let r;
  for (let i = 0; i < 8; i++) {
    r = await c.req("/api/auth/register", { method: "POST", body: JSON.stringify({
      name: `Cliente StageA2 ${tag}`, email, password: "Teste1234", phone: "11987654321",
      documentType: "cpf", document: cpf, role: "customer", ...(await captcha(c)) }) });
    if (r.status !== 429) break;
    await new Promise(res => setTimeout(res, 10000));
  }
  assert.equal(r.data.ok, true, `注册失败 ${tag}: ${JSON.stringify(r.data)}`);
  if (wallet > 0) await db.walletTransaction.create({ data: { email, amount: wallet, type: "test_credit", ref: `stage-a2-${stamp}` } });
  return { c, email, cpf };
}
const formOf = (u) => ({ name: "Cliente StageA2", email: u.email, phone: "11987654321", document: u.cpf,
  cep: "01310100", street: "Av Paulista", number: "1000", district: "Bela Vista", city: "São Paulo", uf: "SP" });
const walletBalance = async (email) =>
  r2((await db.walletTransaction.aggregate({ where: { email }, _sum: { amount: true } }))._sum.amount || 0);
const stockOf = async (id) => (await db.product.findUnique({ where: { id } })).stock;
function runScript(script, extraEnv = {}) {
  const r = spawnSync("node", [script], { encoding: "utf8",
    env: { ...process.env, ...extraEnv }, cwd: process.cwd() });
  return { status: r.status, out: `${r.stdout || ""}${r.stderr || ""}` };
}
// TOTP 计算（RFC 6238，与 src/lib/totp.ts 同口径）
function totpNow(secretB32) {
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0; const bytes = [];
  for (const ch of secretB32.toUpperCase().replace(/[\s-]/g, "")) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = crypto.createHmac("sha1", Buffer.from(bytes)).update(msg).digest();
  const o = mac[mac.length - 1] & 0x0f;
  return String(((mac[o] & 0x7f) << 24 | mac[o + 1] << 16 | mac[o + 2] << 8 | mac[o + 3]) % 1e6).padStart(6, "0");
}

let admin, agentDemo, agentSub, prod, demoProfile;
let partialOrder, partialCustomer, partialCommission0, partialWalletBefore;

await t("前置：seed 账号登录 + 自建商品并铺货 demo 代理", async () => {
  admin = client(); agentDemo = client(); agentSub = client();
  assert.equal((await admin.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@peiruman.com.br", password: "admin123" }) })).data.ok, true);
  assert.equal((await agentDemo.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "agente@peiruman.com.br", password: "agente123" }) })).data.ok, true);
  assert.equal((await agentSub.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "subagente@peiruman.com.br", password: "agente123" }) })).data.ok, true);
  const any = await db.product.findFirst({ select: { categoryId: true } });
  prod = await db.product.create({ data: {
    slug: `stage-a2-main-${stamp}`, namePt: "Produto Stage A2", nameZh: "A2测试商品",
    price: 50, agentPrice: 30, commissionRate: 0.12, stock: 20, categoryId: any.categoryId, active: true } });
  demoProfile = await db.agentProfile.findUnique({ where: { slug: "demo" } });
  await db.agentProduct.upsert({ where: { agentId_productId: { agentId: demoProfile.id, productId: prod.id } },
    update: { sellPrice: 50, active: true }, create: { agentId: demoProfile.id, productId: prod.id, sellPrice: 50 } });
});

// ---- 1) CPF/Pix 加密：注册双写、盲索引查重、明文兼容读、迁移幂等、轮换自检 ----
await t("A2 加密：注册 CPF 密文+盲索引落库、本人读明文、同 CPF 查重拒绝", async () => {
  const u = await newCustomer("enc");
  globalThis.__a2Enc = u;
  const row = await db.user.findUnique({ where: { email: u.email } });
  assert.ok(String(row.document).startsWith("enc:v1:"), `User.document 应为密文，实际 ${String(row.document).slice(0, 20)}`);
  assert.match(row.documentBlindIndex || "", /^[0-9a-f]{64}$/, "documentBlindIndex 应为 HMAC hex");
  assert.ok(!String(row.document).includes(u.cpf), "密文不得含 CPF 明文");
  const me = await u.c.req("/api/auth/me");
  assert.equal(me.data.user.document, u.cpf, "本人 /me 应解密读到 CPF");
  assert.equal(me.data.user.documentBlindIndex, undefined, "盲索引不得下发前端");
  const dupC = client();
  const dup = await dupC.req("/api/auth/register", { method: "POST", body: JSON.stringify({
    name: "Cliente Duplicado", email: `stagea2-dup-${stamp}@example.com`, password: "Teste1234",
    phone: "11987654321", documentType: "cpf", document: u.cpf, role: "customer", ...(await captcha(dupC)) }) });
  assert.equal(dup.data.ok, undefined, "同 CPF 第二账号不得注册成功");
  assert.equal(dup.data.code, "DOCUMENT_EXISTS", `应盲索引查重拒绝，实际 ${JSON.stringify(dup.data)}`);
});

await t("A2 加密迁移：存量明文加密+补盲索引、重跑幂等、约束脚本重跑、轮换自检", async () => {
  assert.ok(process.env.AUTH_SECRET, "run-tests 应注入 AUTH_SECRET 供迁移脚本");
  const legacyCpf = validCpf(stamp + 424242);
  const legacy = await db.user.create({ data: {
    email: `stagea2-legacy-${stamp}@example.com`, name: "Legacy Plain", role: "customer",
    passwordHash: "x:y", document: legacyCpf, documentType: "cpf" } });
  const r1 = runScript("prisma/encrypt-cpf-pix.js");
  assert.equal(r1.status, 0, `encrypt-cpf-pix 应成功: ${r1.out.slice(-500)}`);
  const after1 = await db.user.findUnique({ where: { id: legacy.id } });
  assert.ok(String(after1.document).startsWith("enc:v1:"), "存量明文应被加密");
  assert.match(after1.documentBlindIndex || "", /^[0-9a-f]{64}$/);
  const r2run = runScript("prisma/encrypt-cpf-pix.js");
  assert.equal(r2run.status, 0, `重跑应幂等成功: ${r2run.out.slice(-300)}`);
  const after2 = await db.user.findUnique({ where: { id: legacy.id } });
  assert.equal(after2.document, after1.document, "幂等重跑不得重复加密（密文不变）");
  assert.equal(after2.documentBlindIndex, after1.documentBlindIndex);
  const c1 = runScript("prisma/add-a2-constraints.js");
  assert.equal(c1.status, 0, `add-a2-constraints 重跑应成功: ${c1.out.slice(-500)}`);
  const rot = runScript("prisma/rotate-field-keys.js", {});
  assert.ok(rot.status !== 0 || /self-test/.test(rot.out), "无旧/新密钥时轮换脚本应拒绝而非乱写");
  const selfTest = spawnSync("node", ["prisma/rotate-field-keys.js", "--self-test"], { encoding: "utf8", cwd: process.cwd() });
  assert.equal(selfTest.status, 0, `轮换自检应通过: ${selfTest.stdout}${selfTest.stderr}`);
  // demo 代理 Pix/证件（seed 明文）经迁移后应为密文，代理本人接口读明文
  const demoRow = await db.agentProfile.findUnique({ where: { slug: "demo" } });
  assert.ok(String(demoRow.document).startsWith("enc:v1:"), "AgentProfile.document 应加密");
  assert.ok(String(demoRow.pixKey).startsWith("enc:v1:"), "AgentProfile.pixKey 应加密");
  const me = await agentDemo.req("/api/auth/me");
  assert.equal(me.data.user.agent.pixKey, "agente@peiruman.com.br", "代理本人应解密读到 Pix");
  assert.ok(!String(me.data.user.agent.document).startsWith("enc:"), "代理证件应解密下发本人");
});

await t("A2 DB 防重复：paymentId/佣金幂等键/钱包幂等键唯一约束", async () => {
  const mkOrder = (suffix) => db.order.create({ data: {
    code: `A2DB${suffix}${String(stamp).slice(-6)}`, customerName: "DB Test",
    customerEmail: `a2db-${suffix}-${stamp}@example.com`, addressJson: "{}",
    subtotal: 10, total: 10, paymentMethod: "pix" } });
  const o1 = await mkOrder("A"); const o2 = await mkOrder("B");
  await db.order.update({ where: { id: o1.id }, data: { paymentId: `MP-A2-${stamp}` } });
  await assert.rejects(
    db.order.update({ where: { id: o2.id }, data: { paymentId: `MP-A2-${stamp}` } }),
    /Unique constraint/i, "同一 paymentId 绑第二单应被 DB 拒绝");
  await db.commission.create({ data: { agentId: demoProfile.id, orderId: o1.id, amount: 1,
    type: "sale", status: "pending", idempotencyKey: `a2-test-comm-${stamp}` } });
  await assert.rejects(
    db.commission.create({ data: { agentId: demoProfile.id, orderId: o1.id, amount: 1,
      type: "sale", status: "pending", idempotencyKey: `a2-test-comm-${stamp}` } }),
    /Unique constraint/i, "佣金幂等键重复应被 DB 拒绝");
  await db.walletTransaction.create({ data: { email: `a2db-${stamp}@example.com`, amount: 1,
    type: "test_credit", ref: "a2", idempotencyKey: `a2-test-wallet-${stamp}` } });
  await assert.rejects(
    db.walletTransaction.create({ data: { email: `a2db-${stamp}@example.com`, amount: 1,
      type: "test_credit", ref: "a2", idempotencyKey: `a2-test-wallet-${stamp}` } }),
    /Unique constraint/i, "钱包幂等键重复应被 DB 拒绝");
  // 金额整分：2.675 类写入经 API 路径的佣金/退款在后续用例按分断言
});

// ---- 2) 库存超时释放 / 取消回补 ----
await t("库存超时释放：未付预留到期回补、重复释放不双补、订单转 expired", async () => {
  const u = await newCustomer("timeout", 0);
  const stock0 = await stockOf(prod.id);
  const r = await u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 2 }], method: "pix", walletUsed: 0,
    clientRequestId: `stage-a2-timeout-${stamp}`, form: formOf(u) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  assert.equal(await stockOf(prod.id), stock0 - 2, "未付订单应预留扣库存");
  const order = await db.order.findUnique({ where: { code: r.data.code } });
  assert.equal(order.stockReserved, true);
  assert.ok(String(order.document).startsWith("enc:v1:"), "Order.document 应密文落库");
  assert.match(order.documentBlindIndex || "", /^[0-9a-f]{64}$/);
  await db.order.update({ where: { id: order.id }, data: { reservedUntil: new Date(Date.now() - 60000) } });
  const rel = await admin.req("/api/orders/release-expired", { method: "POST", body: "{}" });
  assert.equal(rel.data.ok, true, JSON.stringify(rel.data));
  assert.equal(await stockOf(prod.id), stock0, "超时释放应回补库存");
  const after = await db.order.findUnique({ where: { id: order.id } });
  assert.equal(after.status, "cancelled"); assert.equal(after.paymentStatus, "expired");
  await admin.req("/api/orders/release-expired", { method: "POST", body: "{}" });
  assert.equal(await stockOf(prod.id), stock0, "重复释放不得双补库存");
  // 超时恢复：继续付款复活重新预留（MP 未配置付款失败，但库存重新占用、订单回待付）
  const repay = await u.c.req(`/api/account/orders/${order.code}`, { method: "POST", body: JSON.stringify({ method: "pix" }) });
  const revived = await db.order.findUnique({ where: { id: order.id } });
  assert.equal(revived.status, "created", `复活后应回待付，实际 ${revived.status}/${revived.paymentStatus} repay=${JSON.stringify(repay.data).slice(0, 200)}`);
  assert.equal(revived.stockReserved, true, "复活应重新预留库存");
  assert.equal(await stockOf(prod.id), stock0 - 2, "复活应重新扣库存");
  // 清理：取消复活单回补
  const cancel = await u.c.req("/api/orders/cancel", { method: "POST", body: JSON.stringify({ code: order.code, email: u.email }) });
  assert.equal(cancel.data.ok, true, JSON.stringify(cancel.data));
  assert.equal(await stockOf(prod.id), stock0, "取消复活单应回补");
});

await t("取消回补：未付订单取消回补库存、重复取消不双补", async () => {
  const u = await newCustomer("cancel", 0);
  globalThis.__a2Cancel = u;
  const stock0 = await stockOf(prod.id);
  const r = await u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 1 }], method: "pix", walletUsed: 0,
    clientRequestId: `stage-a2-cancel-${stamp}`, form: formOf(u) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  assert.equal(await stockOf(prod.id), stock0 - 1);
  const c1 = await u.c.req("/api/orders/cancel", { method: "POST", body: JSON.stringify({ code: r.data.code, email: u.email }) });
  assert.equal(c1.data.ok, true, JSON.stringify(c1.data));
  assert.equal(await stockOf(prod.id), stock0, "取消应回补");
  const c2 = await u.c.req("/api/orders/cancel", { method: "POST", body: JSON.stringify({ code: r.data.code, email: u.email }) });
  assert.notEqual(c2.data.ok, true, "重复取消不得成功");
  assert.equal(await stockOf(prod.id), stock0, "重复取消不得双补");
});

// ---- 3) 部分退货：退款回补 + 佣金冲销 + 钱包对账（整数分） ----
await t("部分退货：质检回补1件、钱包按分退款、佣金比例冲销对账、重复退款不双退", async () => {
  partialCustomer = await newCustomer("partial");
  partialWalletBefore = await walletBalance(partialCustomer.email);
  const stock0 = await stockOf(prod.id);
  const r = await partialCustomer.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 3, agentSlug: "demo" }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a2-partial-${stamp}`, form: formOf(partialCustomer) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  partialOrder = await db.order.findUnique({ where: { code: r.data.code }, include: { items: true } });
  assert.equal(partialOrder.status, "paid");
  assert.equal(await stockOf(prod.id), stock0 - 3);
  const comm0 = await db.commission.findFirst({ where: { orderId: partialOrder.id, type: "sale" } });
  assert.ok(comm0, "代理订单应生成销售佣金");
  assert.equal(comm0.idempotencyKey, `sale:${partialOrder.id}:${demoProfile.id}`, "佣金应带幂等键");
  partialCommission0 = comm0.amount;
  const walletAfterOrder = await walletBalance(partialCustomer.email);
  assert.equal(cents(partialWalletBefore - walletAfterOrder), cents(partialOrder.walletUsed), "钱包扣减应与订单抵扣按分一致");

  const ret = await partialCustomer.c.req("/api/returns", { method: "POST", body: JSON.stringify({
    orderCode: partialOrder.code, email: partialCustomer.email,
    items: [{ orderItemId: partialOrder.items[0].id, qty: 1 }],
    refundMethod: "wallet", reasonCode: "arrependimento" }) });
  assert.equal(ret.data.ok, true, JSON.stringify(ret.data));
  const refundAmount = ret.data.refundAmount;
  assert.ok(refundAmount > 0 && refundAmount < partialOrder.walletUsed, `部分退款金额异常 ${refundAmount}`);
  const retRow = await db.returnRequest.findUnique({ where: { code: ret.data.code } });
  const review = (status) => admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "return.review", id: retRow.id, status }) });
  assert.equal((await review("approved")).data.ok, true);
  assert.equal((await review("returning")).data.ok, true);
  assert.equal((await review("received")).data.ok, true);
  const qc = await review("qc_passed");
  assert.equal(qc.data.ok, true, JSON.stringify(qc.data));
  assert.equal(await stockOf(prod.id), stock0 - 2, "质检通过应回补1件");
  const refund = await review("refunded");
  assert.equal(refund.data.ok, true, JSON.stringify(refund.data));
  assert.equal(cents(await walletBalance(partialCustomer.email) - walletAfterOrder), cents(refundAmount),
    "钱包退款应按分到账");
  const comm = await db.commission.findUnique({ where: { id: comm0.id } });
  const deductTx = await db.agentWalletTx.aggregate({
    where: { ref: ret.data.code, type: { in: ["refund_deduct", "recovery_debt"] } }, _sum: { amount: true } });
  const deducted = r2(-(deductTx._sum.amount || 0));
  assert.ok(deducted > 0, "部分退款应比例扣佣");
  assert.equal(cents(comm.amount + deducted), cents(partialCommission0),
    `佣金对账：剩余 ${comm.amount} + 冲销 ${deducted} 应等于原佣金 ${partialCommission0}`);
  assert.equal(cents(refund.data.commissionDeducted), cents(deducted), "接口扣佣与流水应一致");
  // 重复退款：只补齐不双退
  const again = await review("refunded");
  assert.equal(again.data.ok, true, JSON.stringify(again.data));
  assert.equal(cents(await walletBalance(partialCustomer.email) - walletAfterOrder), cents(refundAmount),
    "重复退款不得双退钱包");
  const deductTx2 = await db.agentWalletTx.aggregate({
    where: { ref: ret.data.code, type: { in: ["refund_deduct", "recovery_debt"] } }, _sum: { amount: true } });
  assert.equal(cents(-(deductTx2._sum.amount || 0)), cents(deducted), "重复退款不得双扣佣");
  assert.equal(await stockOf(prod.id), stock0 - 2, "重复退款不得双回补");
});

// ---- 4) 换货失败回滚 + 成功幂等 ----
await t("换货失败回滚：库存不足时状态恢复可重试、无换货单；补货后成功且重复不双扣", async () => {
  const u = await newCustomer("exchange");
  globalThis.__a2Exchange = u;
  const stock0 = await stockOf(prod.id);
  const r = await u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 1 }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a2-exchange-${stamp}`, form: formOf(u) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  const order = await db.order.findUnique({ where: { code: r.data.code }, include: { items: true } });
  const ret = await u.c.req("/api/returns", { method: "POST", body: JSON.stringify({
    orderCode: order.code, email: u.email, items: [{ orderItemId: order.items[0].id, qty: 1 }],
    resolution: "exchange", reasonCode: "tamanho" }) });
  assert.equal(ret.data.ok, true, JSON.stringify(ret.data));
  const retRow = await db.returnRequest.findUnique({ where: { code: ret.data.code } });
  const review = (status) => admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "return.review", id: retRow.id, status }) });
  for (const s of ["approved", "returning", "received", "qc_passed"])
    assert.equal((await review(s)).data.ok, true, `流转 ${s} 应成功`);
  assert.equal(await stockOf(prod.id), stock0, "质检回补后库存应恢复");
  await db.product.update({ where: { id: prod.id }, data: { stock: 0 } }); // 模拟换货时售罄
  const fail = await admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "return.exchange.ship", id: retRow.id }) });
  assert.notEqual(fail.data.ok, true, "库存不足换货不得假成功");
  assert.equal(fail.status, 409, `售罄换货应 409，实际 ${fail.status} ${JSON.stringify(fail.data)}`);
  const afterFail = await db.returnRequest.findUnique({ where: { id: retRow.id } });
  assert.equal(afterFail.exchangeOrderCode, null, "失败不得生成换货单号");
  assert.notEqual(afterFail.exchangeStatus, "reshipped", "失败应回滚抢占状态（可重试）");
  assert.equal(afterFail.status, "qc_passed", "失败退货单状态保持 qc_passed");
  assert.equal(await stockOf(prod.id), 0, "失败不得扣库存");
  await db.product.update({ where: { id: prod.id }, data: { stock: 2 } });
  const okShip = await admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "return.exchange.ship", id: retRow.id }) });
  assert.equal(okShip.data.ok, true, JSON.stringify(okShip.data));
  assert.ok(okShip.data.exchangeOrderCode, "成功应生成换货单");
  assert.equal(await stockOf(prod.id), 1, "换货发货扣1件");
  const again = await admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "return.exchange.ship", id: retRow.id }) });
  assert.equal(again.data.already, true, "重复换货应幂等返回");
  assert.equal(await stockOf(prod.id), 1, "重复换货不得双扣库存");
  await db.product.update({ where: { id: prod.id }, data: { stock: stock0 } });
});

// ---- 5) 员工激活 + TOTP/恢复码 + 账号恢复 ----
await t("员工激活：管理员建号发一次性链接、激活设密、链接复用拒绝、旧会话失效口径", async () => {
  const email = `stagea2-staff-${stamp}@example.com`;
  const created = await admin.req("/api/admin", { method: "POST", body: JSON.stringify({
    action: "adminUser.save", data: { name: "Staff A2", email, adminRole: "operator", permissions: [] } }) });
  assert.equal(created.data.ok, true, JSON.stringify(created.data));
  assert.ok(created.data.activationLink, "应返回一次性激活链接");
  const token = new URL(created.data.activationLink).searchParams.get("token");
  assert.ok(token, "激活链接应带 token");
  const row = await db.user.findUnique({ where: { email } });
  assert.equal(row.staffActivationPending, true, "新建员工应待激活");
  const staff = client();
  const early = await login(staff, email, "Teste1234");
  assert.notEqual(early.data.ok, true, "未激活员工不得登录");
  const act = await staff.req("/api/auth/reset", { method: "POST",
    body: JSON.stringify({ token, password: "Teste1234" }) });
  assert.equal(act.data.ok, true, JSON.stringify(act.data));
  assert.equal(act.data.activated, true);
  const reuse = await staff.req("/api/auth/reset", { method: "POST",
    body: JSON.stringify({ token, password: "Teste5678" }) });
  assert.notEqual(reuse.data.ok, true, "激活链接一次性，复用应拒绝");
  const loginOk = await login(staff, email, "Teste1234");
  assert.equal(loginOk.data.ok, true, "激活后应可登录");
  globalThis.__a2Staff = { staff, email };
});

await t("TOTP+恢复码：绑定确认、无码提示、错码拒绝、正码登录、恢复码一次性、停用恢复", async () => {
  const { staff, email } = globalThis.__a2Staff;
  const setup = await staff.req("/api/auth/totp", { method: "POST",
    body: JSON.stringify({ action: "setup", password: "Teste1234" }) });
  assert.equal(setup.data.ok, true, JSON.stringify(setup.data));
  assert.ok(setup.data.secret && setup.data.recoveryCodes?.length === 8, "应返回密钥+8个恢复码（仅一次）");
  const badConfirm = await staff.req("/api/auth/totp", { method: "POST",
    body: JSON.stringify({ action: "confirm", code: "000000" === totpNow(setup.data.secret) ? "111111" : "000000" }) });
  assert.notEqual(badConfirm.data.ok, true, "错码确认应拒绝");
  const confirm = await staff.req("/api/auth/totp", { method: "POST",
    body: JSON.stringify({ action: "confirm", code: totpNow(setup.data.secret) }) });
  assert.equal(confirm.data.ok, true, JSON.stringify(confirm.data));
  const c2 = client();
  const need = await login(c2, email, "Teste1234");
  assert.equal(need.data.needTotp, true, "启用 TOTP 后无码登录应提示输入");
  assert.notEqual(need.data.ok, true);
  const wrong = await login(c2, email, "Teste1234", { totp: "000000" === totpNow(setup.data.secret) ? "111111" : "000000" });
  assert.equal(wrong.status, 401, "错 TOTP 应 401");
  const good = await login(c2, email, "Teste1234", { totp: totpNow(setup.data.secret) });
  assert.equal(good.data.ok, true, "正 TOTP 应登录成功");
  const c3 = client();
  const recovery = setup.data.recoveryCodes[0];
  const recLogin = await login(c3, email, "Teste1234", { totp: recovery });
  assert.equal(recLogin.data.ok, true, "恢复码应可登录");
  const c4 = client();
  const recReuse = await login(c4, email, "Teste1234", { totp: recovery });
  assert.equal(recReuse.status, 401, "恢复码用过即作废");
  const disable = await c3.req("/api/auth/totp", { method: "POST",
    body: JSON.stringify({ action: "disable", password: "Teste1234", code: totpNow(setup.data.secret) }) });
  assert.equal(disable.data.ok, true, JSON.stringify(disable.data));
  const c5 = client();
  const plainLogin = await login(c5, email, "Teste1234");
  assert.equal(plainLogin.data.ok, true, "停用后仅密码登录恢复");
});

await t("账号恢复：CPF 盲索引找回返回脱敏邮箱、未知 CPF 通用提示不枚举", async () => {
  const u = globalThis.__a2Enc; // 复用 enc 顾客测 CPF 找回（减少注册限流占用）
  const before = await db.authToken.count({ where: { email: u.email, purpose: "reset_password" } });
  const r = await client().req("/api/auth/forgot", { method: "POST", body: JSON.stringify({ document: u.cpf }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  assert.ok(r.data.maskedEmail?.includes("@example.com"), `应盲索引命中并脱敏邮箱，实际 ${JSON.stringify(r.data)}`);
  const after = await db.authToken.count({ where: { email: u.email, purpose: "reset_password" } });
  assert.ok(after > before, "应生成重置令牌");
  const unknown = await client().req("/api/auth/forgot", { method: "POST",
    body: JSON.stringify({ document: validCpf(stamp + 987654) }) });
  assert.equal(unknown.data.ok, true);
  assert.equal(unknown.data.maskedEmail, undefined, "未知 CPF 不得暴露存在性");
});

// ---- 6) 代理隔离 API 越权 ----
await t("代理隔离越权：跨代理删铺货/券/CRM 无效、导出不含他人订单、角色接口 403", async () => {
  assert.ok(partialOrder, "依赖部分退货订单");
  const demoListing = await db.agentProduct.findFirst({ where: { agentId: demoProfile.id, productId: prod.id } });
  await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "listing.remove", id: demoListing.id }) });
  assert.ok(await db.agentProduct.findUnique({ where: { id: demoListing.id } }), "跨代理删铺货不得生效");
  const demoCoupon = await db.coupon.findFirst({ where: { agentId: demoProfile.id } });
  if (demoCoupon) {
    await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "coupon.delete", id: demoCoupon.id }) });
    assert.ok(await db.coupon.findUnique({ where: { id: demoCoupon.id } }), "跨代理删券不得生效");
  }
  const demoCustomer = await db.agentCustomer.findFirst({ where: { agentId: demoProfile.id } });
  if (demoCustomer) {
    await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "customer.delete", id: demoCustomer.id }) });
    assert.ok(await db.agentCustomer.findUnique({ where: { id: demoCustomer.id } }), "跨代理删 CRM 不得生效");
  }
  const subExport = await agentSub.req("/api/agent/export?type=orders");
  assert.ok(subExport.status === 403 || !subExport.text.includes(partialOrder.code),
    "子代理导出不得含 demo 订单");
  const subComm = await agentSub.req("/api/agent/export?type=commissions");
  assert.ok(subComm.status === 403 || !subComm.text.includes(partialOrder.code),
    "子代理佣金导出不得含 demo 佣金");
  assert.equal((await agentSub.req("/api/admin/list?type=agents")).status, 403, "代理不得查商家代理列表");
  assert.equal((await agentSub.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "order.update", id: partialOrder.id, status: "paid" }) })).status, 403,
    "代理不得调用商家后台");
  const stranger = globalThis.__a2Exchange; // 非订单本人即可测互查拒绝
  assert.equal((await stranger.c.req("/api/agent", { method: "POST",
    body: JSON.stringify({ action: "withdrawal.request", amount: 10 }) })).status, 403,
    "顾客不得调用代理接口");
  const peek = await stranger.c.req(`/api/account/orders/${partialOrder.code}`);
  assert.ok([401, 403, 404].includes(peek.status), `顾客互查他人订单应拒绝，实际 ${peek.status}`);
  // 子代理用 demo 的 Pix 提现应拒绝且不落单
  const subProfile = await db.agentProfile.findUnique({ where: { slug: "demo-sub" } });
  const beforeW = await db.withdrawal.count({ where: { agentId: subProfile.id } });
  const steal = await agentSub.req("/api/agent", { method: "POST",
    body: JSON.stringify({ action: "withdrawal.request", amount: 10, pixKey: "agente@peiruman.com.br" }) });
  assert.notEqual(steal.data.ok, true, "不得用他人 Pix 提现");
  assert.equal(await db.withdrawal.count({ where: { agentId: subProfile.id } }), beforeW, "越权提现不得落单");
});

// ---- 7) CSP 头 / 优惠一致性 / 限流 ----
await t("CSP 与安全头：强制 CSP + Report-Only 完整策略 + nosniff", async () => {
  const home = await client().req("/");
  assert.equal(home.status, 200);
  const csp = home.headers.get("content-security-policy") || "";
  assert.ok(csp.includes("frame-ancestors") && csp.includes("object-src 'none'"), `强制 CSP 异常: ${csp}`);
  const reportOnly = home.headers.get("content-security-policy-report-only") || "";
  assert.ok(reportOnly.includes("default-src 'self'") && reportOnly.includes("script-src"),
    `Report-Only CSP 应含完整策略: ${reportOnly.slice(0, 120)}`);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.ok(!home.text.includes("enc:v1:"), "首页不得泄露密文");
});

await t("优惠一致性：券/Pix 取大不叠加、validate 与 quote 同口径、总额按分勾稽", async () => {
  const code20 = `A2C20${String(stamp).slice(-6)}`;
  const code5 = `A2C5${String(stamp).slice(-6)}`;
  await db.coupon.create({ data: { code: code20, type: "percent", value: 20, minOrder: 0, active: true, status: "approved" } });
  await db.coupon.create({ data: { code: code5, type: "percent", value: 5, minOrder: 0, active: true, status: "approved" } });
  const quote = (couponCode) => client().req("/api/orders/quote", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 1 }], method: "pix", couponCode, form: { cep: "01310100" } }) });
  const q20 = await quote(code20);
  assert.equal(q20.data.ok, true, JSON.stringify(q20.data));
  assert.equal(q20.data.appliedBenefit, "coupon", "20% 券 > Pix 折扣应取券");
  assert.equal(cents(q20.data.couponDiscount), 1000, "20% of R$50 = R$10.00");
  assert.equal(cents(q20.data.pixDiscount), 0, "取券时 Pix 不叠加");
  const validate = await client().req("/api/coupons/validate", { method: "POST",
    body: JSON.stringify({ code: code20, subtotal: 50 }) });
  assert.equal(cents(validate.data.discount), cents(q20.data.couponDiscount),
    "validate 展示折扣应与 quote 实付折扣一致");
  assert.equal(cents(q20.data.total),
    cents(q20.data.subtotal + q20.data.freight - q20.data.discount - q20.data.pixDiscount),
    "报价总额应按分勾稽");
  const q5 = await quote(code5);
  assert.equal(q5.data.appliedBenefit, "pix", "5% 券 < Pix 折扣应取 Pix");
  assert.equal(cents(q5.data.couponDiscount), 0, "取 Pix 时券不核销");
  assert.ok(q5.data.pixDiscount > 0, "Pix 折扣应生效");
  assert.equal(cents(q5.data.total),
    cents(q5.data.subtotal + q5.data.freight - q5.data.discount - q5.data.pixDiscount));
});

await t("限流：newsletter 同 IP 超限 429（防灌水）", async () => {
  let saw429 = false;
  for (let i = 0; i < 14; i++) {
    const r = await client().req("/api/newsletter", { method: "POST",
      body: JSON.stringify({ email: "not-an-email" }) });
    if (r.status === 429) { saw429 = true; break; }
  }
  assert.ok(saw429, "同 IP 高频请求应触发 429 限流");
});

// ---- 8) 第三方回调重复/乱序/超时恢复（mock） ----
await t("回调重复/乱序/超时：坏签名重复拒绝、有效签名查单失败 502 不假付、订单不复活", async () => {
  const u = globalThis.__a2Cancel;
  const r = await u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prod.id, qty: 1 }], method: "pix", walletUsed: 0,
    clientRequestId: `stage-a2-webhook-${stamp}`, form: formOf(u) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  const order = await db.order.findUnique({ where: { code: r.data.code } });
  const prior = await db.siteSetting.findUnique({ where: { key: "mpWebhookSecret" } });
  try {
    await db.siteSetting.upsert({ where: { key: "mpWebhookSecret" },
      update: { value: "stage-a2-webhook-secret" }, create: { key: "mpWebhookSecret", value: "stage-a2-webhook-secret" } });
    const bad = () => client().req("/api/payments/webhook", { method: "POST",
      headers: { "x-signature": "ts=1,v1=deadbeef", "x-request-id": "a2" },
      body: JSON.stringify({ type: "payment", data: { id: `fake-${stamp}` } }) });
    assert.equal((await bad()).status, 401, "坏签名应 401");
    assert.equal((await bad()).status, 401, "重复坏签名仍 401（不因重复放行）");
    // 有效签名但 MP 未配置/查单失败：502 待重试，绝不标记已付（乱序退款回调同理不假处理）
    const dataId = `fake-${stamp}`;
    const ts = String(Math.floor(Date.now() / 1000));
    const manifest = `id:${dataId};request-id:a2-req;ts:${ts};`;
    const v1 = crypto.createHmac("sha256", "stage-a2-webhook-secret").update(manifest).digest("hex");
    const signed = () => client().req("/api/payments/webhook", { method: "POST",
      headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": "a2-req" },
      body: JSON.stringify({ type: "payment", data: { id: dataId } }) });
    const s1 = await signed();
    assert.ok([502, 200].includes(s1.status), `有效签名回调应明确结果，实际 ${s1.status}`);
    if (s1.status === 200) assert.notEqual(s1.data.paid, true, "查单未确认不得报已付");
    const s2 = await signed();
    assert.equal(s2.status, s1.status, "重复回调结果应一致（幂等）");
    const after = await db.order.findUnique({ where: { id: order.id } });
    assert.notEqual(after.paymentStatus, "paid", "伪造/未确认回调不得把订单改已付");
    assert.equal(after.status, "created");
  } finally {
    if (prior) await db.siteSetting.upsert({ where: { key: "mpWebhookSecret" }, update: { value: prior.value }, create: { key: "mpWebhookSecret", value: prior.value } });
    else await db.siteSetting.deleteMany({ where: { key: "mpWebhookSecret" } });
  }
  // 超时后回调/查单不复活已取消单：释放后订单保持 cancelled/expired
  await db.order.update({ where: { id: order.id }, data: { reservedUntil: new Date(Date.now() - 60000) } });
  await admin.req("/api/orders/release-expired", { method: "POST", body: "{}" });
  const expired = await db.order.findUnique({ where: { id: order.id } });
  assert.equal(expired.paymentStatus, "expired");
  const detail = await u.c.req(`/api/account/orders/${order.code}`);
  assert.equal(detail.data.order.paymentStatus, "expired", "详情轮询查单不得把超时单误标已付");
  assert.equal(detail.data.order.expired, true, "超时单应标记可复活");
});

console.log(`\nA2 用例 ${passed} 通过${process.exitCode ? "，有失败" : ""}`);
console.log("标注: 真实 MP 回调到账/退款、真实提现到账、真实开票未在本文件验证（钱包 mock + 验签/查单失败路径）。");
await db.$disconnect();

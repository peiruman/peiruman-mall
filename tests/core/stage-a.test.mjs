// V1.1 A 阶段并发/资金/隔离/对账/第三方异常/性能冒烟（R-A01~A05、A11~A14、A16 的可自动化部分）。
// 运行方式：由 scripts/run-tests.mjs 在 core.test.mjs 之后、同一临时库+seed+生产构建服务上运行；
// 也可单独跑：先用 run-tests 起服务后 `BASE_URL=http://127.0.0.1:3100 DATABASE_URL=file:<临时库> node tests/core/stage-a.test.mjs`。
//
// 【真实资金标注 / mock 边界】本文件不调用 Mercado Pago 真实收款/退款、不真实提现到账、不真实开票：
// 支付走「钱包全额抵扣」本地路径（订单 total=0、paymentId=WALLET-*），退款走钱包原路恢复；
// 第三方用例只验证「未配置/验签失败时明确失败或明确标注 demo，绝不假成功」。
// 真实 MP 小额收款/退款、真实 Pix 提现到账、真实代理分佣、NF-e 真实开票仍须人工验证，未测试前不得标记通过。
import assert from "node:assert";
import { PrismaClient } from "@prisma/client";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const db = new PrismaClient();
const r2 = (n) => Math.round(n * 100) / 100;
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
      for (const c of r.headers.getSetCookie?.() || []) { const m = c.match(/pm_auth=([^;]*)/); if (m) cookie = m[1] ? `pm_auth=${m[1]}` : ""; }
      const text = await r.text();
      let data = {}; try { data = JSON.parse(text); } catch {}
      return { status: r.status, data, text };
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
  const m = String(data.question || "").match(/(\d+)\s*([+-])\s*(\d+)/);
  assert.ok(m, `验证码题目异常: ${JSON.stringify(data)}`);
  return { captchaToken: data.token, captchaAnswer: String(m[2] === "+" ? +m[1] + +m[3] : +m[1] - +m[3]) };
}
const stamp = Date.now();
let seq = 0;
async function newCustomer(tag) {
  seq++;
  const c = client();
  const email = `stagea-${tag}-${stamp}-${seq}@example.com`;
  const cpf = validCpf(stamp + seq * 131);
  const r = await c.req("/api/auth/register", { method: "POST", body: JSON.stringify({
    name: `Cliente StageA ${tag}`, email, password: "Teste1234", phone: "11987654321",
    documentType: "cpf", document: cpf, role: "customer", ...(await captcha(c)) }) });
  assert.equal(r.data.ok, true, `注册失败 ${tag}: ${JSON.stringify(r.data)}`);
  await db.walletTransaction.create({ data: { email, amount: 1000, type: "test_credit", ref: `stage-a-${stamp}` } });
  return { c, email, cpf };
}
const formOf = (u) => ({ name: "Cliente StageA", email: u.email, phone: "11987654321", document: u.cpf,
  cep: "01310100", street: "Av Paulista", number: "1000", district: "Bela Vista", city: "São Paulo", uf: "SP" });
const walletBalance = async (email) =>
  r2((await db.walletTransaction.aggregate({ where: { email }, _sum: { amount: true } }))._sum.amount || 0);
async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise(r => setTimeout(r, 200)); }
}

let admin, agentDemo, agentSub, prodMain, prodLast, refundOrder, refundCommission0, refundCustomer, walletBeforeOrder;
const stageOrderCodes = [];

await t("前置：seed 账号登录（admin/代理 demo/子代理 demo-sub）+ 自建临时商品", async () => {
  admin = client(); agentDemo = client(); agentSub = client();
  assert.equal((await admin.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@peiruman.com.br", password: "admin123" }) })).data.ok, true);
  assert.equal((await agentDemo.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "agente@peiruman.com.br", password: "agente123" }) })).data.ok, true);
  assert.equal((await agentSub.req("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "subagente@peiruman.com.br", password: "agente123" }) })).data.ok, true);
  const any = await db.product.findFirst({ select: { categoryId: true } });
  assert.ok(any, "seed 无商品，无法建临时商品");
  const mk = (suffix, stock) => db.product.create({ data: {
    slug: `stage-a-${suffix}-${stamp}`, namePt: `Produto Stage A ${suffix}`, nameZh: `A阶段测试商品${suffix}`,
    price: 50, agentPrice: 30, commissionRate: 0.12, stock, categoryId: any.categoryId, active: true } });
  prodMain = await mk("main", 50);
  prodLast = await mk("last", 1);
});

// R-A01：并发防重复下单/支付（clientRequestId 幂等）
await t("R-A01 并发同 clientRequestId 三连击：只建一单、库存/钱包只扣一次、同键改参数 409", async () => {
  const u = await newCustomer("idem");
  const stock0 = (await db.product.findUnique({ where: { id: prodMain.id } })).stock;
  const body = JSON.stringify({ items: [{ productId: prodMain.id, qty: 1 }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a-idem-${stamp}`, form: formOf(u) });
  const rs = await Promise.all([0, 1, 2].map(() => u.c.req("/api/orders", { method: "POST", body })));
  const codes = [...new Set(rs.map(r => r.data.code).filter(Boolean))];
  assert.equal(codes.length, 1, `并发幂等应只返回同一订单号，实际 ${JSON.stringify(rs.map(r => [r.status, r.data.code, r.data.error]))}`);
  assert.ok(rs.every(r => r.data.ok), "幂等重试应返回 ok（原订单）而非报错丢单");
  stageOrderCodes.push(codes[0]);
  const orders = await db.order.findMany({ where: { clientRequestId: `stage-a-idem-${stamp}` } });
  assert.equal(orders.length, 1, "同 clientRequestId 落库订单数必须为 1");
  assert.equal(orders[0].status, "paid"); assert.equal(orders[0].total, 0, "钱包全额抵扣 mock 路径 total 应为 0");
  await waitFor(async () => (await db.product.findUnique({ where: { id: prodMain.id } })).stock === stock0 - 1);
  assert.equal((await db.product.findUnique({ where: { id: prodMain.id } })).stock, stock0 - 1, "库存只能扣 1 件");
  const deducts = await db.walletTransaction.findMany({ where: { email: u.email, ref: codes[0], type: "checkout_deduct" } });
  assert.equal(deducts.length, 1, "钱包扣减流水只能一笔");
  const conflict = await u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prodMain.id, qty: 2 }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a-idem-${stamp}`, form: formOf(u) }) });
  assert.equal(conflict.status, 409, `同键改参数应 409，实际 ${conflict.status} ${JSON.stringify(conflict.data)}`);
});

// R-A05：防超卖抢最后库存
await t("R-A05 并发抢最后 1 件：只成一单、另一单明确售罄、库存不为负", async () => {
  const [a, b] = [await newCustomer("race-a"), await newCustomer("race-b")];
  const mk = (u, tag) => u.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prodLast.id, qty: 1 }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a-race-${tag}-${stamp}`, form: formOf(u) }) });
  const rs = await Promise.all([mk(a, "a"), mk(b, "b")]);
  const ok = rs.filter(r => r.data.ok), bad = rs.filter(r => !r.data.ok);
  assert.equal(ok.length, 1, `抢最后库存应只成一单，实际 ${JSON.stringify(rs.map(r => [r.status, r.data.ok, r.data.error]))}`);
  assert.equal(bad.length, 1);
  assert.ok(bad[0].status === 409 || /esgotado|售罄|insuficiente/i.test(bad[0].data.error || ""),
    `失败方应明确售罄，实际 ${bad[0].status} ${JSON.stringify(bad[0].data)}`);
  stageOrderCodes.push(ok[0].data.code);
  const prod = await db.product.findUnique({ where: { id: prodLast.id } });
  assert.equal(prod.stock, 0, "库存应恰好归零、不为负");
  const items = await db.orderItem.findMany({ where: { productId: prodLast.id } });
  assert.equal(items.reduce((s, i) => s + i.qty, 0), 1, "该商品订单明细总量只能 1 件");
});

// R-A02 + R-A03：重复退款只退一笔、佣金冲销对账（钱包 mock 路径）
await t("R-A02/R-A03 并发双退+第三次退款：钱包只恢复一次、佣金冲销金额对账", async () => {
  refundCustomer = await newCustomer("refund");
  walletBeforeOrder = await walletBalance(refundCustomer.email);
  // 佣金归因要求该商品已铺货到代理店铺：临时库内给 demo 补铺货（seed 账号/数据，仅测试库）
  const demoProfile = await db.agentProfile.findUnique({ where: { slug: "demo" } });
  await db.agentProduct.upsert({ where: { agentId_productId: { agentId: demoProfile.id, productId: prodMain.id } },
    update: { sellPrice: 50, active: true }, create: { agentId: demoProfile.id, productId: prodMain.id, sellPrice: 50 } });
  const r = await refundCustomer.c.req("/api/orders", { method: "POST", body: JSON.stringify({
    items: [{ productId: prodMain.id, qty: 1, agentSlug: "demo" }], method: "pix", walletUsed: 1000,
    clientRequestId: `stage-a-refund-${stamp}`, form: formOf(refundCustomer) }) });
  assert.equal(r.data.ok, true, JSON.stringify(r.data));
  stageOrderCodes.push(r.data.code);
  refundOrder = await db.order.findUnique({ where: { code: r.data.code } });
  assert.equal(refundOrder.status, "paid");
  const comms0 = await db.commission.findMany({ where: { orderId: refundOrder.id, type: "sale" } });
  assert.equal(comms0.length, 1, "代理订单应生成一笔销售佣金");
  refundCommission0 = comms0[0].amount;
  assert.ok(refundCommission0 > 0, "佣金金额应 >0");
  const refund = () => admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "order.update", id: refundOrder.id, status: "refunded" }) });
  const rs = await Promise.all([refund(), refund()]);
  assert.ok(rs.some(x => x.data.ok), `至少一笔退款应成功 ${JSON.stringify(rs.map(x => [x.status, x.data.error]))}`);
  await refund(); // 第三次（已退款再退）不得重复恢复钱包/重复冲佣
  const after = await db.order.findUnique({ where: { id: refundOrder.id } });
  assert.equal(after.status, "refunded"); assert.equal(after.paymentStatus, "refunded");
  assert.equal(await walletBalance(refundCustomer.email), walletBeforeOrder,
    "钱包余额应恰好恢复到下单前（只恢复一次，不多退）");
  const restores = await db.walletTransaction.findMany({
    where: { email: refundCustomer.email, ref: refundOrder.code, amount: { gt: 0 } } });
  assert.equal(restores.length, 1, `钱包恢复流水只能一笔，实际 ${restores.length}`);
  const comms = await db.commission.findMany({ where: { orderId: refundOrder.id, type: "sale" } });
  assert.equal(comms.length, 1);
  assert.ok(comms[0].status === "reversed" && comms[0].amount === 0,
    `全额退款后佣金应冲销为 0/reversed，实际 ${comms[0].status}/${comms[0].amount}`);
  const deductTx = await db.agentWalletTx.aggregate({
    where: { ref: refundOrder.code, type: { in: ["refund_deduct", "recovery_debt"] } }, _sum: { amount: true } });
  assert.ok(Math.abs(r2(-(deductTx._sum.amount || 0)) - refundCommission0) <= 0.02,
    `佣金冲销流水应等于原佣金 ${refundCommission0}，实际 ${r2(-(deductTx._sum.amount || 0))}`);
});

// R-A04：提现并发超额（只成功一笔；真实到账未测，mock 标注见文件头）
await t("R-A04 提现并发超额：同额双申请只成功一笔、超额明确拒绝、在途不超可提现", async () => {
  const profile = await db.agentProfile.findUnique({ where: { slug: "demo" } });
  const anyOrder = await db.order.findFirst({ where: { agentSlug: "demo" } });
  assert.ok(profile && anyOrder, "seed 代理/订单缺失");
  await db.commission.create({ data: { agentId: profile.id, orderId: anyOrder.id, amount: 100,
    status: "available", type: "sale", note: `stage-a-${stamp}` } });
  const avail = r2((await db.commission.aggregate({ where: { agentId: profile.id, status: "available" }, _sum: { amount: true } }))._sum.amount || 0);
  const inflight = r2((await db.withdrawal.aggregate({ where: { agentId: profile.id, status: { in: ["pending", "approved"] } }, _sum: { amount: true } }))._sum.amount || 0);
  const balance = r2(avail - inflight);
  assert.ok(balance >= 10, `可提现余额应 >= 最低提现额，实际 ${balance}`);
  const over = await agentDemo.req("/api/agent", { method: "POST",
    body: JSON.stringify({ action: "withdrawal.request", amount: r2(balance + 100) }) });
  assert.equal(over.data.ok, undefined, "超额提现不得成功");
  assert.ok(over.status >= 400, `超额提现应 4xx，实际 ${over.status}`);
  const before = await db.withdrawal.count({ where: { agentId: profile.id, status: "pending", amount: balance } });
  const rs = await Promise.all([0, 1].map(() => agentDemo.req("/api/agent", { method: "POST",
    body: JSON.stringify({ action: "withdrawal.request", amount: balance }) })));
  assert.equal(rs.filter(x => x.data.ok).length, 1,
    `并发同额提现只应成功一笔，实际 ${JSON.stringify(rs.map(x => [x.status, x.data.ok, x.data.error]))}`);
  const after = await db.withdrawal.count({ where: { agentId: profile.id, status: "pending", amount: balance } });
  assert.equal(after - before, 1, "落库待审提现只能新增一笔");
  const inflight2 = r2((await db.withdrawal.aggregate({ where: { agentId: profile.id, status: { in: ["pending", "approved"] } }, _sum: { amount: true } }))._sum.amount || 0);
  assert.ok(inflight2 <= avail + 0.01, `在途提现 ${inflight2} 不得超过可提现佣金 ${avail}`);
});

// 代理数据隔离：两代理互查订单/佣金为空或 403，跨代理删除无效，顾客互查订单拒绝
await t("代理数据隔离：demo-sub 导出不含 demo 订单/佣金、跨代理删除无效、顾客互查订单拒绝", async () => {
  assert.ok(refundOrder, "依赖退款用例订单");
  const own = await agentDemo.req("/api/agent/export?type=orders");
  assert.equal(own.status, 200); assert.ok(own.text.includes(refundOrder.code), "demo 本人导出应含其订单");
  const other = await agentSub.req("/api/agent/export?type=orders");
  assert.ok(other.status === 403 || !other.text.includes(refundOrder.code),
    "demo-sub 导出不得含 demo 的订单");
  const otherComm = await agentSub.req("/api/agent/export?type=commissions");
  assert.ok(otherComm.status === 403 || !otherComm.text.includes(refundOrder.code),
    "demo-sub 佣金导出不得含 demo 订单佣金");
  const demoProfile = await db.agentProfile.findUnique({ where: { slug: "demo" } });
  const listing = await db.agentProduct.findFirst({ where: { agentId: demoProfile.id } });
  const customerRow = await db.agentCustomer.findFirst({ where: { agentId: demoProfile.id } });
  const coupon = await db.coupon.findFirst({ where: { agentId: demoProfile.id } });
  if (listing) await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "listing.remove", id: listing.id }) });
  if (customerRow) await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "customer.delete", id: customerRow.id }) });
  if (coupon) await agentSub.req("/api/agent", { method: "POST", body: JSON.stringify({ action: "coupon.delete", id: coupon.id }) });
  if (listing) assert.ok(await db.agentProduct.findUnique({ where: { id: listing.id } }), "跨代理删铺货不得生效");
  if (customerRow) assert.ok(await db.agentCustomer.findUnique({ where: { id: customerRow.id } }), "跨代理删 CRM 不得生效");
  if (coupon) assert.ok(await db.coupon.findUnique({ where: { id: coupon.id } }), "跨代理删券不得生效");
  assert.equal((await agentSub.req("/api/admin", { method: "POST", body: JSON.stringify({ action: "order.update", id: refundOrder.id, status: "paid" }) })).status, 403,
    "代理不得调用商家后台接口");
  const stranger = await newCustomer("stranger");
  const peek = await stranger.c.req(`/api/account/orders/${refundOrder.code}`);
  assert.ok([401, 403, 404].includes(peek.status) || !peek.text.includes(refundCustomer.email),
    `顾客互查他人订单应拒绝/不泄露，实际 ${peek.status}`);
});

// 财务对账总额勾稽（R-A11 可自动化部分：金额恒等式 + 报表接口 + 未配置对账不假成功）
await t("财务对账勾稽：订单金额恒等式、钱包/佣金/提现汇总一致、利润报表可读", async () => {
  const orders = await db.order.findMany({ where: { code: { in: stageOrderCodes } } });
  assert.ok(orders.length >= 3, "A 阶段订单样本不足");
  for (const o of orders) {
    const expect = r2(o.subtotal + o.freight - o.discount - o.walletUsed - o.giftCardUsed);
    assert.ok(Math.abs(expect - o.total) <= 0.02,
      `订单 ${o.code} 金额不勾稽: subtotal+freight-discount-wallet-gift=${expect} total=${o.total}`);
  }
  const paid = orders.filter(o => o.paymentStatus === "paid");
  const refunded = orders.filter(o => o.paymentStatus === "refunded");
  console.log(`  对账样本: 订单 ${orders.length}（已付 ${paid.length} / 已退款 ${refunded.length}），` +
    `已付总额 R$${r2(paid.reduce((s, o) => s + o.total, 0))}，钱包抵扣 R$${r2(orders.reduce((s, o) => s + o.walletUsed, 0))}`);
  const report = await admin.req("/api/admin/finance-report?granularity=day&periods=7");
  assert.equal(report.data.ok, true, `利润报表应可读 ${JSON.stringify(report.data).slice(0, 200)}`);
  assert.ok(Array.isArray(report.data.rows), "利润报表 rows 应为数组");
  for (const row of report.data.rows)
    for (const k of ["sales", "cost", "commission", "profit", "refundAmount"])
      assert.ok(Number.isFinite(Number(row[k])), `报表字段 ${k} 应为有限数，实际 ${row[k]}`);
  const reconcile = await admin.req("/api/admin/finance-reconcile", { method: "POST", body: JSON.stringify({}) });
  if (reconcile.data.configured === false)
    assert.equal(reconcile.data.ok, false, "MP 未配置时在线对账不得假成功");
  else console.log("  注意: 当前环境 MP 已配置，跳过未配置对账断言（真实对账须人工核 MP 后台）");
});

// 第三方接口异常：mock 不可达/未配置时不假成功（验签拒绝、物流/开票/支付测试明确标注）
await t("第三方异常不假成功：webhook 验签拒绝、物流同步 demo 标注、开票 demo 标注", async () => {
  const prior = await db.siteSetting.findUnique({ where: { key: "mpWebhookSecret" } });
  try {
    await db.siteSetting.deleteMany({ where: { key: "mpWebhookSecret" } });
    const noSecret = await client().req("/api/payments/webhook", { method: "POST",
      body: JSON.stringify({ type: "payment", data: { id: "stage-a-fake-1" } }) });
    assert.ok(!(noSecret.status === 200 && noSecret.data.paid),
      `无 webhook secret 不得把伪造回调处理为已付款，实际 ${noSecret.status} ${JSON.stringify(noSecret.data)}`);
    await db.siteSetting.upsert({ where: { key: "mpWebhookSecret" },
      update: { value: "stage-a-test-secret" }, create: { key: "mpWebhookSecret", value: "stage-a-test-secret" } });
    const badSig = await client().req("/api/payments/webhook", { method: "POST",
      headers: { "x-signature": "ts=1,v1=deadbeef", "x-request-id": "stage-a" },
      body: JSON.stringify({ type: "payment", data: { id: "stage-a-fake-2" } }) });
    assert.equal(badSig.status, 401, `坏签名 webhook 应 401，实际 ${badSig.status} ${JSON.stringify(badSig.data)}`);
  } finally {
    if (prior) await db.siteSetting.upsert({ where: { key: "mpWebhookSecret" }, update: { value: prior.value }, create: { key: "mpWebhookSecret", value: prior.value } });
    else await db.siteSetting.deleteMany({ where: { key: "mpWebhookSecret" } });
  }
  const paidOrder = await db.order.findFirst({ where: { code: { in: stageOrderCodes }, status: "paid" } });
  assert.ok(paidOrder, "需要一笔已付订单测物流/开票标注");
  const sync = await admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "order.tracking.sync", id: paidOrder.id }) });
  const syncText = JSON.stringify(sync.data);
  assert.ok(sync.data.demo === true || sync.data.ok === false || /demo|演示|未配置|não configurad/i.test(syncText),
    `物流未配置同步应明确 demo/失败，不得编造真实轨迹: ${syncText.slice(0, 300)}`);
  const inv = await admin.req("/api/admin", { method: "POST",
    body: JSON.stringify({ action: "invoice.issue", orderId: paidOrder.id }) });
  if (inv.data.ok) {
    assert.equal(inv.data.invoice?.demo, true,
      `Focus 未配置时开票必须标注 demo（无税务效力），实际 ${JSON.stringify(inv.data.invoice).slice(0, 300)}`);
  } else {
    console.log(`  开票明确失败（亦可接受，不假成功）: ${inv.status} ${JSON.stringify(inv.data).slice(0, 200)}`);
  }
});

// R-A16 可自动化部分：优惠配置一致性（公告/Pix/免邮读同一后台配置；生产实际值须人工核对）
await t("R-A16 优惠配置一致：首页公告含后台 Pix/免邮数值（生产值人工核对）", async () => {
  const settings = Object.fromEntries((await db.siteSetting.findMany()).map(s => [s.key, s.value]));
  const pix = settings.pixDiscountPercent, freeShip = settings.freeShippingThreshold || settings.freeFreightThreshold;
  const home = await client().req("/");
  assert.equal(home.status, 200);
  if (pix) assert.ok(home.text.includes(`${pix}%`) || home.text.includes(`${pix} %`),
    `首页应展示后台配置的 Pix 折扣 ${pix}%`);
  console.log(`  后台配置: pixDiscountPercent=${pix ?? "(未设)"} 免邮门槛=${freeShip ?? "(未设/其他键名)"}；生产站三处一致须部署后人工截图核对`);
});

// 性能冒烟：首页/商品列表/搜索 API 并发，p95 记录，阈值宽松（防明显回归，非生产性能结论）
await t("性能冒烟：首页/商品列表/搜索并发 20，p95 记录且宽松阈值内", async () => {
  const targets = [
    { name: "首页 /", path: "/", limit: 8000 },
    { name: "商品列表 /produtos", path: "/produtos", limit: 8000 },
    { name: "搜索API /api/search/suggest", path: "/api/search/suggest?q=meia", limit: 5000 },
  ];
  for (const target of targets) {
    const times = [];
    const rs = await Promise.all(Array.from({ length: 20 }, async () => {
      const t0 = Date.now();
      const r = await fetch(BASE + target.path, { headers: { Origin: BASE } }).catch(e => ({ status: 0, error: e }));
      if (r.text) await r.text().catch(() => {});
      times.push(Date.now() - t0);
      return r.status;
    }));
    times.sort((a, b) => a - b);
    const p50 = times[Math.floor(times.length * 0.5)], p95 = times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)];
    console.log(`  PERF ${target.name}: n=20 p50=${p50}ms p95=${p95}ms max=${times[times.length - 1]}ms status=${[...new Set(rs)].join(",")}`);
    assert.ok(rs.every(s => s >= 200 && s < 400), `${target.name} 并发应全部 2xx/3xx，实际 ${rs.join(",")}`);
    assert.ok(p95 < target.limit, `${target.name} p95=${p95}ms 超宽松阈值 ${target.limit}ms`);
  }
});

console.log(`\nA阶段用例 ${passed} 通过${process.exitCode ? "，有失败" : ""}`);
console.log("标注: 真实 MP 收款/退款、真实提现到账、真实分佣、NF-e 真实开票、生产性能均未在本文件验证（钱包 mock + 未配置标注路径）。");
await db.$disconnect();

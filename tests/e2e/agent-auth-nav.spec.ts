import { test, expect } from "@playwright/test";
import { zh, loginAgent } from "./helpers";

const AGENT_PAGES = ["/agent","/agent/identidade","/agent/produtos","/agent/loja","/agent/estudio","/agent/dominio","/agent/marketing","/agent/pedidos","/agent/carteira","/agent/plano","/agent/conta","/agent/precos","/agent/promocoes","/agent/materiais","/agent/clientes","/agent/equipe","/agent/relatorios","/agent/treinamento","/agent/notificacoes","/agent/ajuda"];

test("未登录访问代理/商家后台被拦，API拒绝", async ({ page, request }) => {
  await zh(page.context());
  await page.goto("/agent"); await expect(page).toHaveURL(/\/conta\?tab=login/);
  await page.goto("/admin"); await expect(page).toHaveURL(/\/conta/);
  const r = await request.post("/api/agent", { data: { action: "withdrawal.request", amount: 10 } });
  expect([401, 403]).toContain(r.status());
  const me = await (await request.get("/api/auth/me")).json();
  expect(me.user).toBeNull();
});

test("代理登录 + 全部导航页逐项可达（非空白）", async ({ page }, info) => {
  await zh(page.context()); await loginAgent(page);
  for (const href of AGENT_PAGES) {
    const resp = await page.goto(href);
    expect(resp?.status(), href).toBeLessThan(400);
    await expect(page.locator("body")).toBeVisible();
    const text = (await page.locator("body").innerText()).trim();
    expect(text.length, `${href} 空白`).toBeGreaterThan(20);
  }
  await page.goto("/agent/conta");
  await page.screenshot({ path: `test-results/screenshots/agent-conta-${info.project.name}.png`, fullPage: true });
});

test("手机底部五栏 + 抽屉菜单逐项点击", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "仅手机项目");
  await zh(page.context()); await loginAgent(page);
  for (const label of ["选品", "店铺", "订单", "我的", "工作台"]) {
    await page.getByRole("link", { name: label, exact: true }).last().click();
    await page.waitForLoadState("domcontentloaded");
    expect((await page.locator("body").innerText()).trim().length).toBeGreaterThan(20);
  }
  await page.getByRole("button", { name: "打开菜单" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: "test-results/screenshots/agent-drawer-mobile.png" });
  await page.getByRole("link", { name: /佣金钱包/ }).click();
  await expect(page).toHaveURL(/\/agent\/carteira/);
  // 顶栏通知/帮助/回首页
  await page.getByRole("link", { name: "通知" }).click(); await expect(page).toHaveURL(/notificacoes/);
  await page.getByRole("link", { name: "客服帮助" }).click(); await expect(page).toHaveURL(/ajuda/);
  await page.getByRole("link", { name: "回商城首页" }).first().click(); await expect(page).toHaveURL(/\/$/);
});

test("退出当前账户：本机失效，其他设备保持登录", async ({ browser }) => {
  const c1 = await browser.newContext(); const c2 = await browser.newContext();
  await zh(c1); await zh(c2);
  const p1 = await c1.newPage(); const p2 = await c2.newPage();
  await loginAgent(p1); await loginAgent(p2);
  await p1.goto("/agent/conta");
  p1.on("dialog", d => d.accept());
  await p1.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(p1).toHaveURL(/\/conta\?tab=login/);
  await p1.goto("/agent").catch(async () => { await p1.waitForTimeout(1000); await p1.goto("/agent"); });
  await expect(p1).toHaveURL(/tab=login/);
  const me1 = await (await c1.request.get("/api/auth/me")).json(); expect(me1.user).toBeNull();
  await p2.goto("/agent"); await expect(p2).toHaveURL(/\/agent$/);
  await c1.close(); await c2.close();
});

test("退出所有设备：含本机全部会话失效", async ({ browser }) => {
  const c1 = await browser.newContext(); const c2 = await browser.newContext();
  await zh(c1); await zh(c2);
  const p1 = await c1.newPage(); const p2 = await c2.newPage();
  await loginAgent(p1); await loginAgent(p2);
  await p1.goto("/agent/conta");
  p1.on("dialog", d => d.accept());
  await p1.getByRole("button", { name: "退出所有设备", exact: true }).click();
  await expect(p1).toHaveURL(/\/conta\?tab=login/);
  await p2.reload().catch(async () => { await p2.waitForTimeout(1000); await p2.goto("/conta?tab=login"); });
  await expect(p2).toHaveURL(/tab=login/);
  const me2 = await (await c2.request.get("/api/auth/me")).json(); expect(me2.user).toBeNull();
  await c1.close(); await c2.close();
});

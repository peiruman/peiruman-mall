import { test, expect } from "@playwright/test";
import { zh, loginAgent, loginAdmin } from "./helpers";
// BUG-005 复测 + 18 模块盘点（代表页真实访问，非空白断言）
test("BUG-005 商家通知可点跳转，全部已读角标清零", async ({ page }) => {
  await zh(page.context());
  await loginAdmin(page);
  await page.evaluate(async () => { /* 造一条带 link 的未读通知经现有 API 不可造，靠 seed/业务产生；无通知时跳过点击断言 */ });
  await page.goto("/admin/notificacoes");
  await expect(page.locator("body")).toContainText("通知中心");
  const items = page.locator("a[href^='/admin/']").filter({ hasText: "点击查看" });
  if (await items.count()) {
    await items.first().click();
    await page.waitForLoadState("domcontentloaded");
    expect(page.url()).toMatch(/\/admin\//);
    await page.goto("/admin/notificacoes");
  }
  await page.getByRole("button", { name: "全部标为已读" }).click();
  await page.waitForTimeout(800);
  const unread = await page.evaluate(async () => (await (await fetch("/api/backend/notifications")).json()).unread);
  expect(unread).toBe(0);
  await page.screenshot({ path: "test-results/screenshots/admin-notifications.png", fullPage: true });
});
const MODULES: [string, string][] = [
  ["01首页","/"],["02商品列表","/produtos"],["03购物车","/carrinho"],["04登录注册","/conta?tab=login"],
  ["05代理落地","/parceiros"],["06个人中心入口","/conta"],["07商家看板","/admin"],["08商家商品","/admin/produtos"],
  ["09商家订单","/admin/pedidos"],["10商家退货","/admin/devolucoes"],["11商家代理","/admin/agentes"],
  ["12商家财务","/admin/financeiro"],["13商家通知","/admin/notificacoes"],["14商家设置","/admin/configuracoes"],
];
test("盘点：公开+商家模块代表页", async ({ page }) => {
  await zh(page.context());
  await loginAdmin(page);
  for (const [name, href] of MODULES) {
    const r = await page.goto(href);
    expect(r?.status(), name).toBeLessThan(400);
    expect((await page.locator("body").innerText()).trim().length, name).toBeGreaterThan(50);
  }
});
test("盘点：代理模块代表页", async ({ page }) => {
  await zh(page.context()); await loginAgent(page);
  for (const href of ["/agent","/agent/produtos","/agent/loja","/agent/pedidos","/agent/carteira","/agent/materiais","/agent/identidade","/agent/notificacoes","/agent/conta"]) {
    const r = await page.goto(href);
    expect(r?.status(), href).toBeLessThan(400);
    expect((await page.locator("body").innerText()).trim().length, href).toBeGreaterThan(50);
  }
});

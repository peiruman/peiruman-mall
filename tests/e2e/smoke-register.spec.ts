import { test, expect } from "@playwright/test";
import { zh, validCpf } from "./helpers";

test("核心页面冒烟：首页/商品/代理落地/购物车", async ({ page }, info) => {
  await zh(page.context());
  for (const href of ["/", "/produtos", "/parceiros", "/carrinho"]) {
    const r = await page.goto(href);
    expect(r?.status(), href).toBeLessThan(400);
    expect((await page.locator("body").innerText()).trim().length).toBeGreaterThan(50);
  }
  await page.goto("/");
  await page.screenshot({ path: `test-results/screenshots/home-${info.project.name}.png` });
});

test("顾客注册全流程（验证码+CPF）", async ({ page }) => {
  await zh(page.context());
  await page.goto("/conta?tab=register");
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.getByPlaceholder("姓名").fill("Cliente Teste");
  await page.getByPlaceholder(/CPF 必填/).fill(validCpf());
  await page.getByPlaceholder(/WhatsApp 必填/).fill("11987654321");
  await page.getByPlaceholder("E-mail").fill(`e2e-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').first().fill("Teste1234");
  const q = await page.locator("body").innerText();
  const m = q.match(/(\d+)\s*([+-])\s*(\d+)\s*=\s*\?/);
  expect(m, "验证码题目").toBeTruthy();
  const ans = m![2] === "+" ? +m![1] + +m![3] : +m![1] - +m![3];
  await page.getByPlaceholder(/算出答案/).fill(String(ans));
  await page.waitForTimeout(2200); // 防机器人填表时长
  await page.locator("form button").last().click();
  await expect.poll(async () => page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user?.role).catch(() => null), { timeout: 20_000 }).toBe("customer");
  await page.waitForLoadState("networkidle").catch(() => {});
  await expect.poll(async () => page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user?.role).catch(() => null), { timeout: 20_000 }).toBe("customer");
});

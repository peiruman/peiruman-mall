import { test, expect } from "@playwright/test";
import { zh, loginAdmin } from "./helpers";
// BUG-011: 结账页手机往下滚动弹回顶部。根因吸顶头收缩在流高度。
test("BUG-011 手机结账页滚动不回弹，页面高度稳定", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "仅手机项目");
  await zh(page.context()); await loginAdmin(page);
  await page.evaluate(() => localStorage.setItem("pm_cart", JSON.stringify([{ productId: "x", slug: "x", name: "Teste", price: 29.9, qty: 1 }])));
  await page.goto("/checkout");
  await expect(page.locator("body")).toContainText(/结账|收货人/);
  await page.waitForTimeout(800);
  const h0 = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(600);
  const y1 = await page.evaluate(() => window.scrollY);
  const h1 = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.waitForTimeout(800);
  const y2 = await page.evaluate(() => window.scrollY);
  expect(h1).toBe(h0); // 滚动中页面高度不得突变
  expect(y1).toBeGreaterThan(500);
  expect(Math.abs(y2 - y1)).toBeLessThan(5); // 不回弹
  await page.screenshot({ path: "test-results/screenshots/checkout-scroll-mobile.png" });
});

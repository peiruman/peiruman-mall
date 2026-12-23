import { defineConfig } from "@playwright/test";
import fs from "fs";

// 本机沙箱 Chromium 优先（环境禁止下载浏览器）；CI 用 playwright install 的 chromium。
const sandboxChromium = "/opt/hatch/bin/hatch-chromium-sandbox";
const executablePath = process.env.CHROMIUM_PATH || (fs.existsSync(sandboxChromium) ? sandboxChromium : undefined);
export default defineConfig({
  testDir: "./tests/e2e",
  // UX 巡检（94页）单独运行：npx playwright test ux-inspection --config 后去掉此忽略；默认回归不跑
  testIgnore: process.env.UX_INSPECTION ? [] : ["**/ux-inspection.spec.ts"],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e-results.json" }]],
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});

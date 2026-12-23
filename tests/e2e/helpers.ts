import { Page, BrowserContext, expect } from "@playwright/test";
export const AGENT = { email: "agente@peiruman.com.br", password: "agente123" };
export async function zh(context: BrowserContext) {
  await installProxy(context);
  await context.addCookies([{ name: "pm_lang", value: "zh", url: process.env.BASE_URL || "http://127.0.0.1:3100" }]);
}
export async function loginAgent(page: Page) {
  await page.goto("/conta?tab=login");
  await page.waitForLoadState("networkidle").catch(() => {});
  for (let i = 0; i < 3; i++) {
    await page.getByPlaceholder("E-mail").fill(AGENT.email);
    await page.locator('input[type="password"]').first().fill(AGENT.password);
    if (await page.getByPlaceholder("E-mail").inputValue() === AGENT.email) break;
    await page.waitForTimeout(500);
  }
  await page.locator("form button").last().click();
  await page.waitForURL(/\/agent/, { timeout: 20_000 });
  await expect(page.locator("body")).toContainText(/代理|PARTNER/);
}
export function validCpf(seed = Date.now()) {
  const base = String(seed).slice(-9).padStart(9, "1").split("").map(Number);
  const digit = (arr: number[], start: number) => {
    const s = arr.reduce((a, n, i) => a + n * (start - i), 0);
    const d = (s * 10) % 11; return d === 10 ? 0 : d;
  };
  const d1 = digit(base, 10); const d2 = digit([...base, d1], 11);
  return [...base, d1, d2].join("");
}

// 沙箱 Chromium 无网络：路由拦截在 Node 侧代理到本地服务（CI 真浏览器直连亦可，代理无害）。
export async function installProxy(context: BrowserContext) {
  const base = process.env.BASE_URL || "http://127.0.0.1:3100";
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    try {
      const headers: Record<string, string> = { ...req.headers() };
      delete headers.host; delete headers["content-length"];
      const doFetch = () => fetch(base + url.pathname + url.search, {
        method: req.method(), headers, redirect: "manual",
        body: ["GET", "HEAD"].includes(req.method()) ? undefined : req.postDataBuffer() || undefined,
      });
      let r; try { r = await doFetch(); } catch { await new Promise(res => setTimeout(res, 500)); r = await doFetch(); }
      const out: Record<string, string> = {};
      r.headers.forEach((v, k) => { if (!["set-cookie", "content-encoding", "content-length", "transfer-encoding"].includes(k)) out[k] = v; });
      for (const c of r.headers.getSetCookie?.() || []) {
        const m = c.match(/^([^=]+)=([^;]*)/); if (!m) continue;
        if (!m[2] || /max-age=0/i.test(c)) await context.clearCookies({ name: m[1] }).catch(() => {});
        else await context.addCookies([{ name: m[1], value: m[2], url: base }]).catch(() => {});
      }
      await route.fulfill({ status: r.status, headers: out, body: Buffer.from(await r.arrayBuffer()) });
    } catch { await route.fulfill({ status: 502, body: "proxy error" }); }
  });
}

export async function loginAdmin(page: Page) {
  await page.goto("/conta?tab=login");
  await page.waitForLoadState("networkidle").catch(() => {});
  for (let i = 0; i < 3; i++) {
    await page.getByPlaceholder("E-mail").fill("admin@peiruman.com.br");
    await page.locator('input[type="password"]').first().fill("admin123");
    if (await page.getByPlaceholder("E-mail").inputValue() === "admin@peiruman.com.br") break;
    await page.waitForTimeout(500);
  }
  await page.locator("form button").last().click();
  await page.waitForURL(/\/admin/, { timeout: 20_000 });
}

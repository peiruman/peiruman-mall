// V1.1 全站产品细节巡检（只巡检不改业务）：六身份 × 主要页面，采集指标+截图，输出 JSON。
import { test, BrowserContext, Page } from "@playwright/test";
import fs from "fs";
import { installProxy, validCpf } from "./helpers";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const OUT = "ux-inspection";
fs.mkdirSync(OUT + "/screenshots", { recursive: true });
const results: any[] = [];

async function api(path: string, opts: any = {}, cookie = "") {
  const r = await fetch(BASE + path, { ...opts, headers: { "Content-Type": "application/json", Origin: BASE, Referer: BASE + "/", cookie, ...(opts.headers || {}) } });
  const setCookie = r.headers.getSetCookie?.() || [];
  return { status: r.status, data: await r.json().catch(() => ({})), cookie: setCookie.map(c => c.split(";")[0]).join("; ") };
}
async function captcha() {
  const { data } = await api("/api/auth/captcha");
  const m = String(data.question).match(/(\d+)\s*([+\-x×])\s*(\d+)/);
  const ans = m ? (m[2] === "+" ? +m[1] + +m[3] : m[2] === "-" ? +m[1] - +m[3] : +m[1] * +m[3]) : 0;
  return { captchaToken: data.token, captchaAnswer: String(ans) };
}
async function login(email: string, password: string) {
  const r = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  return r.cookie;
}
async function register(role: string, seed: number) {
  const email = `ux${role}${seed}@exemplo.com.br`;
  const body: any = { name: "Ux Teste Silva", email, password: "Teste1234", phone: "11988887777", role,
    documentType: "cpf", document: validCpf(seed), formStartedAt: Date.now() - 10000, ...(await captcha()) };
  if (role === "agent") {
    body.slug = `uxloja${seed}`;
    body.identityImageData = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(2048, 7)]).toString("base64");
    body.identityImageName = "doc.png";
  }
  const r = await api("/api/auth/register", { method: "POST", body: JSON.stringify(body) });
  return { email, cookie: r.cookie, status: r.status, data: r.data };
}

async function metrics(page: Page) {
  return page.evaluate(() => {
    const vw = innerWidth;
    const els = [...document.querySelectorAll("a,button,input,select,textarea")] as HTMLElement[];
    const visible = els.filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; });
    const small = visible.filter(e => { const r = e.getBoundingClientRect(); return r.height < 36 || r.width < 24; })
      .slice(0, 12).map(e => `${e.tagName.toLowerCase()}:${(e.innerText || (e as any).placeholder || e.getAttribute("aria-label") || "").trim().slice(0, 24)}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
    const fonts = new Set<string>(), radii = new Set<string>(), btnBg = new Set<string>();
    document.querySelectorAll("body *").forEach(e => { const s = getComputedStyle(e as Element);
      if ((e as HTMLElement).innerText?.trim()) fonts.add(s.fontSize); });
    visible.filter(e => e.tagName === "BUTTON").forEach(e => { const s = getComputedStyle(e);
      radii.add(s.borderRadius); if (s.backgroundColor !== "rgba(0, 0, 0, 0)") btnBg.add(s.backgroundColor); });
    const text = document.body.innerText || "";
    const emoji = (text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || []).length;
    const deadLinks = [...document.querySelectorAll("a")].filter(a => { const h = a.getAttribute("href");
      return !h || h === "#" || h.startsWith("javascript:"); }).length;
    const brokenImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src.slice(-60)).slice(0, 8);
    const overflowEls = [...document.querySelectorAll("body *")].filter(e => { const r = (e as HTMLElement).getBoundingClientRect();
      return r.right > vw + 2 && r.width > 0 && getComputedStyle(e as Element).position !== "fixed"; })
      .slice(0, 8).map(e => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 40)}`);
    const noLabel = [...document.querySelectorAll("input,select,textarea")].filter(i => {
      const el = i as HTMLInputElement; return el.type !== "hidden" && !el.placeholder && !el.getAttribute("aria-label") &&
        !(el.id && document.querySelector(`label[for="${el.id}"]`)); }).length;
    return {
      title: document.title, h1: document.querySelector("h1")?.textContent?.trim().slice(0, 60) || "",
      scrollW: document.documentElement.scrollWidth, vw, hOverflow: document.documentElement.scrollWidth > vw + 1,
      overflowEls, clickables: visible.length, smallTargets: small,
      fontSizes: [...fonts].sort((a, b) => parseFloat(a) - parseFloat(b)),
      btnRadii: [...radii], btnColors: [...btnBg].slice(0, 14),
      emoji, deadLinks, brokenImgs, inputsNoLabel: noLabel,
      zhChars: (text.match(/[\u4e00-\u9fff]/g) || []).length,
      ptWords: (text.match(/\b(de|para|com|você|produto|pedido|conta|loja|entrar|comprar)\b/gi) || []).length,
      textLen: text.length,
      fixedBottom: [...document.querySelectorAll("body *")].filter(e => { const s = getComputedStyle(e as Element);
        const r = (e as HTMLElement).getBoundingClientRect(); return s.position === "fixed" && r.bottom >= innerHeight - 2 && r.height > 30; }).length,
    };
  });
}

async function visit(ctx: BrowserContext, role: string, lang: string, width: number, path: string, shot = true) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  const errors: string[] = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
  page.on("pageerror", e => errors.push("PAGEERROR " + String(e).slice(0, 160)));
  const t0 = Date.now();
  let status = 0, finalUrl = "";
  try {
    const resp = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 30000 });
    status = resp?.status() || 0;
    await page.waitForTimeout(1200);
    finalUrl = page.url().replace(BASE, "");
    const m = await metrics(page);
    const name = `${role}-${lang}-${width}-${path.replace(/[^a-z0-9]+/gi, "_").slice(0, 50)}`;
    if (shot) await page.screenshot({ path: `${OUT}/screenshots/${name}.png` }).catch(() => {});
    results.push({ role, lang, width, path, finalUrl, status, ms: Date.now() - t0, errors: [...new Set(errors)].slice(0, 6), shot: shot ? `screenshots/${name}.png` : null, ...m });
  } catch (e: any) {
    results.push({ role, lang, width, path, finalUrl, status, error: String(e).slice(0, 200), errors });
  }
  await page.close();
}

async function ctxWith(browser: any, cookie: string, lang: string) {
  const ctx = await browser.newContext();
  await installProxy(ctx);
  const cookies: any[] = [{ name: "pm_lang", value: lang, url: BASE }];
  for (const part of cookie.split(";").map(s => s.trim()).filter(Boolean)) {
    const i = part.indexOf("="); cookies.push({ name: part.slice(0, i), value: part.slice(i + 1), url: BASE });
  }
  await ctx.addCookies(cookies);
  return ctx;
}

test("ux inspection crawl", async ({ browser }) => {
  test.setTimeout(1500000);
  const seed = Date.now() % 100000000;
  const consumer = await register("customer", seed + 1);
  const applicant = await register("agent", seed + 2);
  const cookies: Record<string, string> = {
    guest: "", consumer: consumer.cookie, applicant: applicant.cookie,
    agent: await login("agente@peiruman.com.br", "agente123"),
    admin: await login("admin@peiruman.com.br", "admin123"),
  };
  // 员工：用管理员 API 尝试创建子账号（接口形态未知则记录）
  let employeeNote = "未创建";
  const empTry = await api("/api/admin", { method: "POST", body: JSON.stringify({ action: "adminUser.save", data: { email: `uxemp${seed}@exemplo.com.br`, name: "Ux Funcionario", password: "Teste1234", adminRole: "support", permissions: [] } }) }, cookies.admin);
  employeeNote = `POST /api/admin adminUser.save -> ${empTry.status} ${JSON.stringify(empTry.data).slice(0, 200)}`;
  cookies.employee = await login(`uxemp${seed}@exemplo.com.br`, "Teste1234");
  results.push({ role: "_setup", consumerStatus: consumer.status, applicantStatus: applicant.status, applicantData: applicant.data, employeeNote,
    hasCookie: Object.fromEntries(Object.entries(cookies).map(([k, v]) => [k, !!v])) });

  const only = process.env.UX_ONLY;
  const guestPages = ["/", "/produtos", "/produto/meia-listrada-punho", "/carrinho", "/checkout", "/parceiros", "/revenda", "/conta?tab=login", "/conta?tab=register", "/conta/recuperar", "/loja/demo", "/faq", "/sobre", "/atendimento", "/politicas/privacidade"];
  const consumerPages = ["/", "/conta", "/carrinho", "/checkout", "/produto/meia-listrada-punho"];
  const applicantPages = ["/agent", "/agent/identidade", "/agent/produtos", "/agent/conta"];
  const agentPages = ["/agent", "/agent/produtos", "/agent/loja", "/agent/pedidos", "/agent/carteira", "/agent/materiais", "/agent/conta", "/agent/identidade", "/agent/notificacoes", "/loja/demo"];
  const adminPages = ["/admin", "/admin/produtos", "/admin/pedidos", "/admin/agentes", "/admin/financeiro", "/admin/clientes", "/admin/configuracoes", "/admin/notificacoes", "/admin/estoque", "/admin/marketing", "/admin/homepage", "/admin/sistema", "/admin/conta"];
  const employeePages = ["/admin", "/admin/pedidos", "/admin/financeiro", "/admin/produtos"];

  // 中文 390 全量 + 桌面 1440 抽样 + 葡语 390 抽样 + 320/430 宽度抽样
  const planAll: [string, string[]][] = [["guest", guestPages], ["consumer", consumerPages], ["applicant", applicantPages], ["agent", agentPages], ["admin", adminPages], ["employee", employeePages]];
  for (const [role, pages] of planAll.filter(([r]) => !only || only.split(',').includes(r))) {
    const ctx = await ctxWith(browser, cookies[role], "zh");
    for (const p of pages) await visit(ctx, role, "zh", 390, p);
    await ctx.close();
  }
  if (only) { fs.writeFileSync(`${OUT}/results-${only}.json`, JSON.stringify(results, null, 1)); console.log("UX_ONLY_DONE", results.length); return; }
  for (const [role, pages] of [["guest", ["/", "/produto/meia-listrada-punho", "/parceiros"]], ["agent", ["/agent", "/agent/produtos"]], ["admin", ["/admin", "/admin/produtos", "/admin/pedidos"]]] as [string, string[]][]) {
    const ctx = await ctxWith(browser, cookies[role], "zh");
    for (const p of pages) await visit(ctx, role, "zh", 1440, p);
    await ctx.close();
  }
  for (const [role, pages] of [["guest", ["/", "/produtos", "/produto/meia-listrada-punho", "/parceiros", "/conta?tab=register"]], ["agent", ["/agent", "/agent/produtos", "/agent/carteira"]], ["admin", ["/admin", "/admin/pedidos"]]] as [string, string[]][]) {
    const ctx = await ctxWith(browser, cookies[role], "pt");
    for (const p of pages) await visit(ctx, role, "pt", 390, p);
    await ctx.close();
  }
  for (const w of [320, 430]) {
    const ctx = await ctxWith(browser, "", "zh");
    for (const p of ["/", "/produto/meia-listrada-punho", "/checkout"]) await visit(ctx, "guest", "zh", w, p);
    await ctx.close();
    const ctx2 = await ctxWith(browser, cookies.agent, "zh");
    await visit(ctx2, "agent", "zh", w, "/agent");
    await ctx2.close();
  }
  // 权限边界：游客/消费者直达后台
  for (const [role, p] of [["guest", "/admin"], ["guest", "/agent"], ["consumer", "/admin"], ["consumer", "/agent"], ["agent", "/admin"]] as [string, string][]) {
    const ctx = await ctxWith(browser, cookies[role], "zh");
    await visit(ctx, role + "-perm", "zh", 390, p, false);
    await ctx.close();
  }
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
  console.log("UX_INSPECTION_PAGES", results.length);
});

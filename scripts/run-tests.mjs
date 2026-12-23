// 一键测试：临时库 db push + seed → build（可 --no-build）→ 起服务 → 核心用例 + Playwright E2E。
// 任一失败退出码非 0（pre-deploy/CI 据此阻止部署）。
import { spawn, spawnSync } from "child_process";
import fs from "fs"; import os from "os"; import path from "path";
const root = process.cwd();
const noBuild = process.argv.includes("--no-build");
const coreOnly = process.argv.includes("--core-only");
const e2eOnly = process.argv.includes("--e2e-only");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "peiruman-test-"));
const dbUrl = `file:${path.join(tmp, "test.db")}`;
const port = process.env.TEST_PORT || "3100";
const env = { ...process.env, DATABASE_URL: dbUrl, AUTH_SECRET: "test-secret-peiruman-ci-0123456789",
  BASE_URL: process.env.BASE_URL || `http://127.0.0.1:${port}`, NODE_ENV: "development" };
// 隔离项目 .env：否则 Prisma/Next 可能读到本地 dev.db，与临时测试库不一致（真实 bug 已复现）
const envFile = path.join(root, ".env"); const envBak = path.join(root, ".env.test-backup");
const hadEnv = fs.existsSync(envFile);
if (hadEnv) fs.renameSync(envFile, envBak);
const restoreEnv = () => { if (hadEnv && fs.existsSync(envBak)) fs.renameSync(envBak, envFile); };
process.on("exit", restoreEnv);
function run(cmd, args, extraEnv = {}) {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...env, ...extraEnv }, cwd: root });
  if (r.status !== 0) { console.error(`✗ 失败: ${cmd} ${args.join(" ")}`); restoreEnv(); process.exit(r.status || 1); }
}
run("npx", ["prisma", "generate"]);
run("npx", ["prisma", "db", "push", "--skip-generate"]);
run("node", ["prisma/seed.js"]);
run("node", ["prisma/add-refund-fields.js"]);
// A2：防重复约束 + CPF/Pix 加密迁移在临时库先行验证（幂等脚本，seed 明文证件被加密）
run("node", ["prisma/add-a2-constraints.js"]);
run("node", ["prisma/encrypt-cpf-pix.js"]);
if (!noBuild) run("npm", ["run", "build"], { NODE_ENV: "production" });
const server = spawn("npx", ["next", "start", "-H", "0.0.0.0", "-p", port],
  { env: { ...env, NODE_ENV: "production" }, cwd: root, stdio: ["ignore", "pipe", "pipe"], detached: true });
server.stdout.on("data", d => process.stdout.write(`[server] ${d}`));
server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
let code = 0;
try {
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (server.exitCode !== null) throw new Error("服务进程已退出（端口占用或启动失败）"); try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {}
    if (Date.now() > deadline) throw new Error("服务启动超时");
    await new Promise(r => setTimeout(r, 1000));
  }
  if (!e2eOnly) {
    const r = spawnSync("node", ["tests/core/core.test.mjs"], { stdio: "inherit", env, cwd: root }); code = r.status || 0;
    // A 阶段并发/资金/隔离/对账/第三方异常/性能冒烟（core 后、同一临时库运行；钱包 mock 路径，真实资金未测标注见文件头）
    const a = spawnSync("node", ["tests/core/stage-a.test.mjs"], { stdio: "inherit", env, cwd: root });
    if (!code) code = a.status || 0;
    // A2：库存回补/换货回滚/TOTP/员工激活/代理隔离/佣金对账/CSP/限流/优惠/回调乱序（mock 边界见文件头）
    const a2 = spawnSync("node", ["tests/core/stage-a2.test.mjs"], { stdio: "inherit", env, cwd: root });
    if (!code) code = a2.status || 0;
  }
  if (!code && !coreOnly) {
    const r = spawnSync("npx", ["playwright", "test"], { stdio: "inherit", env, cwd: root });
    code = r.status || 0;
  }
} catch (e) { console.error(e); code = 1; }
try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); }
restoreEnv(); setTimeout(() => process.exit(code), 500);

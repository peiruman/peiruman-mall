// 部署门禁：备份存在性 → tsc → build → 核心+E2E 全测。任一失败 exit 非0，禁止部署。
import { spawnSync } from "child_process"; import fs from "fs";
const backups = fs.existsSync("backups") ? fs.readdirSync("backups").filter(d => /^\d{8}-\d{6}$/.test(d)).sort() : [];
if (!backups.length) { console.error("✗ 无稳定版备份（backups/<时间戳>），禁止部署。先按 TESTING-STANDARD 备份。"); process.exit(1); }
console.log(`✓ 稳定版备份: backups/${backups[backups.length - 1]}`);
for (const [cmd, args] of [["npx", ["tsc", "--noEmit"]], ["node", ["scripts/run-tests.mjs"]]]) {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) { console.error("✗ 门禁未通过，禁止部署生产环境。"); process.exit(r.status || 1); }
}
console.log("\n✓ pre-deploy 门禁全部通过，允许打包/部署。");

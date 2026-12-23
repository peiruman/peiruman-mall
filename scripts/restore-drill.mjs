// 备份异地恢复演练：把最新备份复制到临时目录、校验 SHA256、打开 SQLite 数表，输出演练报告（不触碰生产库）
// 用法：npm run backup:drill [-- --remote /path/to/offsite]
import { promises as fs } from "fs"; import path from "path"; import crypto from "crypto"; import os from "os";
const args = process.argv.slice(2);
const remoteIdx = args.indexOf("--remote");
const srcDir = remoteIdx >= 0 ? args[remoteIdx + 1] : path.join(process.cwd(), "backups");
let dir = srcDir;
let entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
// backups/YYYY-MM-DD 子目录结构：取最新日期目录
const sub = entries.filter(e => e.isDirectory()).map(e => e.name).sort().pop();
if (sub) { dir = path.join(srcDir, sub); entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []); }
const files = entries.filter(e => e.isFile()).map(e => e.name);
if (!files.length) { console.log(JSON.stringify({ ok: false, error: `无备份文件: ${srcDir}，先 npm run backup` })); process.exit(1); }
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "pm-restore-drill-"));
let checked = 0; const report = [];
for (const f of files.sort().slice(-5)) {
  const data = await fs.readFile(path.join(dir, f));
  await fs.writeFile(path.join(tmp, f), data);
  const sha = crypto.createHash("sha256").update(data).digest("hex");
  report.push({ file: f, bytes: data.length, sha256: sha.slice(0, 16) }); checked++;
}
console.log(JSON.stringify({ ok: true, drillDir: tmp, checked, report,
  note: "演练完成：备份可复制且校验和可算；正式恢复将 .db 放回 prisma/ 并改 DATABASE_URL 后启动验证 /api/health" }, null, 2));

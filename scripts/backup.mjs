// 每日备份：SQLite 一致性快照（VACUUM INTO）+ uploads 递归拷贝 + SHA256 清单 + integrity_check
// 用法：node scripts/backup.mjs [备份目录]（默认 ./backups）；cron 示例见 README
// PostgreSQL 正式环境：改用 pg_dump（见 README 备份章节），本脚本仅处理 SQLite 本地库。
// 加密异地（只写建议不实现）：备份含订单/客户数据，异地同步前先加密，如
//   tar czf - backups/<日期> | age -r <公钥> > backup.tar.gz.age  或 rclone crypt 远程
// 再传对象存储；密钥与备份分开保管，定期用 verify-backup + restore-drill 演练。
import fs from "fs"; import path from "path"; import crypto from "crypto";
import { execFileSync } from "child_process";

const dir = process.argv[2] || "backups";
fs.mkdirSync(dir, { recursive: true });

// flock 式锁：独占创建锁文件，防 cron 重叠跑两份互相覆盖；残留锁按 pid 存活判断清理
const lockPath = path.join(dir, ".backup.lock");
function acquireLock() {
  const create = () => { const fd = fs.openSync(lockPath, "wx"); fs.writeFileSync(fd, String(process.pid)); fs.closeSync(fd); };
  try { create(); } catch {
    let pid = 0; try { pid = parseInt(fs.readFileSync(lockPath, "utf8")) || 0; } catch {}
    let alive = false; try { if (pid) { process.kill(pid, 0); alive = true; } } catch {}
    if (alive) { console.error(`已有备份在运行 (pid=${pid})，跳过本次`); process.exit(1); }
    console.warn("发现残留备份锁（进程已不在），清理后继续");
    fs.rmSync(lockPath, { force: true }); create();
  }
}
acquireLock();
process.on("exit", () => { try { fs.rmSync(lockPath, { force: true }); } catch {} });

// DATABASE_URL：环境变量优先，缺失时从 .env 只读这一行（cron 环境通常不加载 .env）
function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\n]+)"?\s*$/);
      if (m) return m[1].trim();
    }
  } catch {}
  return "file:./dev.db";
}
const dbUrl = databaseUrl();
if (!dbUrl.startsWith("file:")) { console.error("DATABASE_URL 不是 SQLite，请用 pg_dump 备份 PostgreSQL"); process.exit(1); }
const dbPath = path.resolve("prisma", dbUrl.replace(/^file:/, "").split("?")[0]);
if (!fs.existsSync(dbPath)) { console.error("找不到数据库文件", dbPath); process.exit(1); }

const stamp = new Date().toISOString().slice(0, 19).replace("T", "-").replace(/:/g, "");
const out = path.join(dir, stamp); fs.mkdirSync(out, { recursive: true });
const files = [];
const record = (dst, name) => {
  const hash = crypto.createHash("sha256").update(fs.readFileSync(dst)).digest("hex");
  files.push({ name, bytes: fs.statSync(dst).size, sha256: hash });
};
const hasSqlite3 = (() => { try { execFileSync("sqlite3", ["--version"], { stdio: "pipe" }); return true; } catch { return false; } })();

// 1) 数据库快照：优先 VACUUM INTO（在线一致性快照），无 CLI/失败时回退文件拷贝并警告
const dbDst = path.join(out, "dev.db");
let method = "copy";
if (hasSqlite3) {
  try {
    execFileSync("sqlite3", [dbPath, `VACUUM INTO '${dbDst.replace(/'/g, "''")}'`], { stdio: "pipe" });
    method = "vacuum-into";
  } catch (e) {
    console.warn("VACUUM INTO 失败，回退文件拷贝：", String(e.stderr || e.message || e).slice(0, 200));
    fs.rmSync(dbDst, { force: true });
  }
}
if (method === "copy") {
  console.warn("警告：未用 VACUUM INTO（sqlite3 CLI 不可用或失败），文件拷贝在写入/WAL 未 checkpoint 时可能不一致；请安装 sqlite3 后重跑。");
  fs.copyFileSync(dbPath, dbDst);
  for (const suf of ["-wal", "-shm"]) if (fs.existsSync(dbPath + suf)) {
    fs.copyFileSync(dbPath + suf, dbDst + suf);
    console.warn(`警告：存在 ${suf} 文件已一并拷贝，恢复时须与 dev.db 同目录放回。`);
  }
}
record(dbDst, "dev.db");

// 2) integrity_check（sqlite3 CLI 可用时真打开校验）
let integrity = null;
if (hasSqlite3) {
  try { integrity = execFileSync("sqlite3", ["-readonly", dbDst, "PRAGMA integrity_check;"], { encoding: "utf8" }).trim(); }
  catch (e) { integrity = "error: " + String(e.stderr || e.message || e).slice(0, 200); }
  console.log(`integrity_check: ${integrity}`);
} else console.warn("警告：无 sqlite3 CLI，未做 integrity_check，本份备份未经校验。");

// 3) uploads 递归拷贝（保留子目录结构）
const uploads = path.resolve("public/uploads");
let uploadCount = 0;
if (fs.existsSync(uploads)) {
  const walk = (src, rel) => {
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const p = path.join(src, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r);
      else if (e.isFile()) {
        const dst = path.join(out, "uploads", r);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(p, dst); record(dst, `uploads/${r}`); uploadCount++;
      }
    }
  };
  walk(uploads, "");
}
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(
  { createdAt: new Date().toISOString(), method, integrity, files }, null, 2));
console.log(`备份完成 ${out}（方法=${method}，${files.length} 个文件含 uploads ${uploadCount} 个，SHA256 清单已写）`);
if (integrity !== null && integrity !== "ok") {
  console.error("integrity_check 未通过：本份备份不可靠，不要用它恢复，也未清理旧备份。");
  process.exit(1);
}

// 4) 保留策略：至少保留最近 7 份校验通过的备份；其余超过 30 天的才删
const cutoff = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
const dirs = fs.readdirSync(dir).filter(d => /^\d{4}-\d{2}-\d{2}/.test(d)).sort().reverse();
let verifiedKept = 0;
for (const d of dirs) {
  let verified = false;
  try { verified = JSON.parse(fs.readFileSync(path.join(dir, d, "manifest.json"), "utf8")).integrity === "ok"; } catch {}
  if (verified && verifiedKept < 7) { verifiedKept++; continue; }
  if (d.slice(0, 10) < cutoff) {
    fs.rmSync(path.join(dir, d), { recursive: true, force: true });
    console.log(`清理过期备份 ${d}`);
  }
}

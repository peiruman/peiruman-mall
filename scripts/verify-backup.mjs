// 恢复校验：核对 manifest SHA256，并真打开 SQLite 做 integrity_check + 核心表行数
// 用法：node scripts/verify-backup.mjs backups/<日期目录>
// 无 sqlite3 CLI 时退化为文件头（SQLite format 3）+ 大小检查，并明确标注未经完整校验。
import fs from "fs"; import path from "path"; import crypto from "crypto";
import { execFileSync } from "child_process";
const dir = process.argv[2]; if (!dir) { console.error("用法: node scripts/verify-backup.mjs <备份目录>"); process.exit(1); }
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
let ok = true;
for (const f of manifest.files) {
  const p = path.join(dir, f.name);
  const hash = fs.existsSync(p) ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : "missing";
  const pass = hash === f.sha256; ok = ok && pass;
  console.log(`${pass ? "✓" : "✗"} ${f.name} ${f.bytes} bytes`);
}
const dbFile = (manifest.files.find(f => f.name.endsWith(".db")) || {}).name || "dev.db";
const dbPath = path.join(dir, dbFile);
const CORE_TABLES = ["User", "AgentProfile", "Category", "Product", "Order", "OrderItem", "SiteSetting"];
let dbChecked = false;
if (fs.existsSync(dbPath)) {
  const hasSqlite3 = (() => { try { execFileSync("sqlite3", ["--version"], { stdio: "pipe" }); return true; } catch { return false; } })();
  if (hasSqlite3) {
    try {
      const integrity = execFileSync("sqlite3", ["-readonly", dbPath, "PRAGMA integrity_check;"], { encoding: "utf8" }).trim();
      console.log(`integrity_check: ${integrity}`);
      if (integrity !== "ok") ok = false;
      const tables = execFileSync("sqlite3", ["-readonly", dbPath,
        "SELECT name FROM sqlite_master WHERE type='table';"], { encoding: "utf8" }).split("\n").map(s => s.trim());
      for (const t of CORE_TABLES) {
        if (!tables.includes(t)) { console.log(`✗ 核心表缺失 ${t}`); ok = false; continue; }
        const n = execFileSync("sqlite3", ["-readonly", dbPath, `SELECT count(*) FROM "${t}";`], { encoding: "utf8" }).trim();
        console.log(`✓ 表 ${t}: ${n} 行`);
      }
      dbChecked = true;
    } catch (e) {
      console.log("✗ 打开数据库失败：", String(e.stderr || e.message || e).slice(0, 200)); ok = false;
    }
  } else {
    const head = Buffer.alloc(16);
    const fd = fs.openSync(dbPath, "r"); fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
    const magicOk = head.toString("utf8").startsWith("SQLite format 3");
    const size = fs.statSync(dbPath).size;
    console.log(`${magicOk ? "✓" : "✗"} 文件头 SQLite format 3，大小 ${size} bytes（无 sqlite3 CLI，未做 integrity_check/核心表校验，装 sqlite3 后重验）`);
    if (!magicOk || size === 0) ok = false;
  }
} else { console.log(`✗ 数据库文件缺失 ${dbFile}`); ok = false; }
console.log(ok ? `校验通过${dbChecked ? "（含数据库真打开校验）" : "（仅哈希/文件头）"}，可用于恢复` : "校验失败，不要用此备份恢复");
process.exit(ok ? 0 : 1);

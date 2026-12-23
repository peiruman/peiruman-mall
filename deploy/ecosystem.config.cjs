// PM2 样例：pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup
// 单实例（SQLite + 进程内限流表，多实例会互相不一致；切 PostgreSQL 后再评估 cluster）。
const path = require("path");
module.exports = {
  apps: [{
    name: "peiruman",
    cwd: path.join(__dirname, ".."),
    script: "./node_modules/next/dist/bin/next",
    args: "start -H 127.0.0.1 -p 3000", // 只绑本机，公网只走 Nginx 443
    instances: 1,
    exec_mode: "fork",
    autorestart: true,
    max_memory_restart: "1G",
    restart_delay: 3000,
    env: { NODE_ENV: "production", PORT: "3000", HOSTNAME: "127.0.0.1" },
    out_file: "./logs/pm2-out.log",
    error_file: "./logs/pm2-error.log",
    merge_logs: true,
    time: true,
  }],
};

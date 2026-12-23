# PEIRUMAN 完整版本备份与恢复说明（2026-12-22）
版本：phase1-inventory-20261222（Git tag 同名）。备份日期：2026-12-22。
BUG 清单见 PHASE1-INVENTORY-2026-12-22.md（BUG-001~010）。

## 备份包内容
- 完整源码：src/（商城前台、商家后台、代理后台）、prisma/（schema 60 个模型、seed、迁移/补丁脚本）、scripts/、tests/、deploy/、public/ 静态资源、配置文件与全部报告 .md。
- 静态资源清单：public 共 25 文件约 62MB（videos 约 61MB、images 约 1.2MB、logo/favicon）；用户上传图在服务器 public/uploads（不入包，单独备份）。
- 不含：.env 与任何密钥、真实数据库/客户数据、node_modules、.next、测试结果。敏感信息不入包。
- 依赖/环境：Node v24.22.1（engines >=20）、npm 10.9.4、Next 14.2.35、React 18.3.1、Prisma 5.22.0、TypeScript 5.6.3、@playwright/test 1.57.0；生产 Ubuntu 24.04 + Nginx + PM2 单实例 + SQLite。
- 数据库：结构以 prisma/schema.prisma 为准；本地仅测试库结构。生产库可恢复加密备份：服务器 cron 每日备份后用 `openssl enc -aes-256-cbc -salt -pbkdf2` 或 age 加密再异地存放，口令线下保管；恢复先解密、integrity_check、再替换 prod.db 并重启。切勿把明文生产库放进代码包/Git。
- 部署配置：deploy/nginx.conf.example（443 反代 127.0.0.1:3000、Host 透传、限流）、deploy/ecosystem.config.cjs（PM2）；.env 按 .env.example 键名在服务器填写。
- 第三方 API（仅名称，无密钥值）：Mercado Pago 收款/退款/Webhook、Resend SMTP、Focus NFe 发票、Loggi/Correios 物流（Loggi 审核中、Correios 未开通）、WhatsApp/Meta/Instagram、TikTok、Google（Search Console/Ads/GTM）、Meta/TikTok Pixel、Cloudflare DNS、Hostinger VPS、Registro.br 域名。密钥在商家后台系统设置与服务器 .env，用户自行保管。

## 架构
Next.js 14 App Router 单体：商城前台 + 商家后台(/admin) + 代理后台(/agent) + 69 个 API 路由；Prisma+SQLite；自定义 JWT cookie 会话（tokenVersion 吊销）；代理子域名/自有域名 Host 路由；中葡双语 cookie；CI：.github/workflows/ci.yml + 本地 scripts/pre-deploy.mjs 门禁。

## 新服务器恢复教程
1. 装 Node 20+、Nginx、PM2；解压备份包到 /var/www/peiruman-mall。
2. cp .env.example .env，填 DATABASE_URL=file:./prod.db、AUTH_SECRET（16+ 位随机）、站点域名；第三方密钥在后台填。
3. npm ci && npx prisma generate && npx prisma db push（全新空库；已有生产库则放入解密后的 prod.db，勿 db push 覆盖）。
4. node prisma/add-refund-fields.js（幂等）。
5. npm run build && pm2 start deploy/ecosystem.config.cjs。
6. Nginx 按 deploy/nginx.conf.example 配置 + HTTPS 证书；域名 DNS 指新服务器。
7. 冒烟：首页、/conta 登录、/admin、/agent、测试订单；npm test 全绿后才对外。
回滚：解压 backups/<时间戳> 源码覆盖、恢复对应数据库备份、build、pm2 restart。

## Git
本地仓库已 init 并打 tag；私有 GitHub 仓库需用户本人账号授权后才能推送（未授权前不上传任何代码）。

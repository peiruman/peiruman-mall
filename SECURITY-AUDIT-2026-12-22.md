# PEIRUMAN 上线前安全审计（2026-12-22，OWASP Top 10 / ASVS）

范围：前端/后端/API/数据库/部署配置（源码）。**未访问线上 VPS**，服务器项为配置清单需在 VPS 核对。
备份：`~/workspace/peiruman-mall-backup-20261222-security/peiruman-mall-src-backup.tar.gz`（62M，排除 node_modules/.next/*.db）。
既有 SECURITY-AUDIT/QA/DEEP-AUDIT 已修项复核：Next 14.2.35、CSRF 同源、crypto 单号、scrypt、tokenVersion、证件/发票权限点仍成立；"越权通过/限流覆盖"结论已被本轮发现推翻（见高危 1-4），已修复。

## 高危（已修复）

| # | 漏洞 | 位置/证据 | 修复 |
|---|---|---|---|
| H1 | 低权限员工读发件箱明文重置链接接管超管 | mail.ts 无条件存 demoLink/bodyHtml；admin/risk 仅验 role 返回 outbox 全字段 | SMTP 已配时不存/发送后清空；risk 接口+页面加 system 权限+字段白名单 |
| H2 | 未登录按邮箱查他人钱包；未验证邮箱冒领提现 | account/wallet GET ?email=；提现不查 emailVerifiedAt | GET 未登录 401 只查本人；邮箱合并仅已验证；提现强制邮箱验证；改邮箱清验证+发验证邮件 |
| H3 | 员工权限只藏菜单，页面直达读全量财务/CPF/Pix | 28 个 admin 子页面无 hasPermission | adminGuard 服务端守卫全覆盖（conta/看板/帮助除外） |
| H4 | 8 个 admin 子路由缺权限点（CSV 导入覆盖价格、改域名、运费、list 全字段、NF-e 导出 CPF、税务、评价） | admin/{import-products,domain,freight,list,nfe-export,tax-report,risk,reviews} | 逐路由补权限点；list 按 type 分权+白名单，costPrice 仅 super/finance；导出记日志 |
| H5 | 钱包并发超额抵扣；取消/超时不退钱包/礼品卡 | orders 先聚合后写流水无事务；reservations 不恢复 | 建单+扣减同事务重算余额；终态幂等恢复；复活重扣 |
| H6 | 代理提现重复申请/重复核销 | 可提现只减 pending；审核无条件 update | 扣 pending+approved，申请事务；审核 updateMany 抢占+同事务核销 |
| H7 | 退货退款并发双退、多退运费、错退渠道 | 先副作用后改状态；整单判断重复加量 | 状态抢占后副作用；累计含进行中；按 MP/钱包/礼品卡拆分原路退；扣佣幂等 |
| H8 | MP Webhook 验签不强制，付费版订阅重放续期 | 无 secret 返回 true；验签失败仍处理；到期重置 now+30 | 生产无 secret 503、验签失败 401；到期只延长到 max(现到期,now+30) 且 25 天内不重复；refunded/charged_back 冻结佣金 |
| H9 | Meta 社交回调无 state 覆盖店铺令牌 | auth/callback 任意 admin GET 即换令牌 | settings 权限+确认页+一次性 nonce POST 才换；error 通知去重 |
| H10 | 代理订单页下发顾客 CPF/地址/支付ID/礼品卡号 | agent/pedidos 全字段传客户端 | 服务端 select 白名单 |
| H11 | 生产 demo/test 支付可生成已付款单、付费版免费开通 | payment.ts 未配置 token 卡支付 approved | 生产未配置全部支付方式失败；付费版未配置 503；DEMO 退款不假成功 |
| H12 | settings.save 任意键覆盖密钥；员工默认密码；删员工无超管校验；手动建代理 90% 佣金 | admin/route.ts | 键白名单+secrets.save 专用（仅超管）；强制初始密码+首登改密；删除超管校验；佣金上限 25% |
| H13 | 备份含明文密钥/证件且快照可能不一致、无加密异地 | scripts/backup.mjs copyFile 运行中 SQLite | VACUUM INTO+integrity_check+递归 uploads+保留≥7 份校验通过+锁；加密异地见 VPS 清单（未实现 rclone） |
| H14 | seed 默认弱口令/演示代理 approved；AUTH_SECRET 占位值可启动 | prisma/seed.js、.env.example | 生产无 ADMIN_PASSWORD 拒绝建管理员，演示仅 SEED_DEMO=1；占位/过短 secret 生产拒绝启动；example 改空值 |

## 中危（已修复）

- 登录防爆破：账号维度 10 次/15 分锁定（防 XFF 轮换）+邮箱/IP 5 次；dummy scrypt 防时序枚举；密码上限 128；IP 取 cf-connecting-ip/XFF 末段。**管理员 TOTP 双重验证已实现**（可选启用默认关，AES-256-GCM 存 SiteSetting、恢复码、账号安全页绑定，见下）。
- 继续付款换方式保留 Pix 折扣/重复创建支付：禁止换方式、同方式复用未过期支付、CLAIM 抢占防并发。
- 优惠券/草稿并发超用：条件更新原子核销，草稿绑邮箱。
- 佣金按毛额/混店归因/自购不拦截：改实收分摊、逐行归因、自购佣金冻结。
- 代理限价绕过：报价 max(代理价,当前限价)，bulk 铺货走 checkPrice。
- 查单/退货/产品页敏感下发：白名单，去 giftCardCode/paymentId/IP/设备/agentPrices 全量/reviews.orderCode。
- CSV 公式注入：共用 csv.ts（trimStart 后 =+-@ 加 '），提现/NF-e/代理导出统一。
- WhatsApp webhook 无 secret 可伪造通知：未配 App Secret 拒绝 POST（503），条数/体积上限。⚠️ 上线前须在后台配 WhatsApp App Secret，否则回调被拒。
- 上传：代理须实名+人脸、mustChangePassword 拦截；GIF 转 WebP、sharp 失败拒绝不存原图；证件魔数校验；证件图 PDF attachment+CSP sandbox。
- AI 接口：代理实名门槛+限流 20/分；middleware 限流补 whatsapp/payments webhook 60/分、account 60/分、admin/agent 写 120/分，key 路径模板化。
- AuthToken：发新废旧、原子消费。
- 审计日志：product.save/publish 价格 before/after、删除类全补 logOp、giftCard 卡号脱敏、敏感导出记日志、TOTP 启用/停用记日志。
- 安全头：COOP same-origin；完整 CSP 以 Report-Only 下发（观察无误报后切强制，README 已写）；uploads 缓存 1 天。
- 部署：package.json start 绑 127.0.0.1、engines node>=20；新增 deploy/nginx.conf.example（未知 Host 444、XFF 覆盖、45m、limit_req、uploads 禁脚本）+ deploy/ecosystem.config.cjs（单实例）。

## 低危/残余风险（未修或部分修，须知悉）

1. **SiteSetting 密钥与证件照片在 DB 明文**（MP/Focus/SMTP/社媒 token、身份证 base64、CPF/Pix 明文）：字段级加密未做（改动面大、怕坏支付）。缓解：DB 文件 chmod 600、备份加密异地、VPS 只开 22/80/443。后续迭代做 AES-GCM 字段加密+证件迁私有存储。
2. 金额 Float（66 字段）未迁 Decimal/分；财务唯一约束（Commission/WalletTx 幂等键、paymentId 唯一）未加（需查存量重复+db push），应用层已原子化。
3. CSP 强制版仍只有 frame-ancestors 等，完整版 Report-Only 待观察后切换。
4. 限流内存单实例：禁止 PM2 cluster；扩容迁 Redis/Nginx。
5. 依赖：next 14.2.35/react 18.3.1/prisma 5.22 老主线，`npm audit` 本环境被 registry 拦截未跑，服务器上跑一次确认；制定升级计划。
6. 注册邮箱/CPF 枚举提示、验证码可重用、登录 CSRF、会话 7 天无空闲超时：低危保留。
7. 注册来源（UTM/ref）无 DB 字段：/parceiros 只存 localStorage+链接透传。
8. 仅退款未发货单库存不回补、换货中途失败部分扣库存：预存问题未动。

## 已核查无漏洞

- SQL 注入：仅 health 模板字面量 SELECT 1，其余 Prisma 参数化。
- XSS：dangerouslySetInnerHTML 仅 JSON-LD（转义 <）、像素（ID 白名单）、条码 SVG、面单静态脚本；评价/装修/描述 React 转义。
- 金额服务端重算、券/Pix 取大不叠加、总折扣封顶、库存原子预留、礼品卡条件扣减。
- 买家提现事务+状态抢占；代理数据按 agentId 隔离无 IDOR；证件/发票接口权限点+no-store。
- 密钥不下发浏览器（stripSecretSettings，含 totp: 键）；payments/config 只下发 publicKey。
- CSRF 同源校验覆盖带 cookie 写 API（webhook 走签名）。

## 管理员双重验证（TOTP）

商家后台 → 🔐 账号安全 → 🛡️ 双重验证 → 输密码启用 → 验证器 App 输入设置密钥 → 保存 8 个恢复码 → 输 6 位码确认。默认关闭不影响现有登录。锁死恢复：恢复码登录，或服务器删 SiteSetting 的 totp:{userId} 键。⚠️ 勿更换 AUTH_SECRET（TOTP 密钥由其派生解密，换了验证码失效，恢复码仍可用）。

## VPS 加固清单（在服务器逐项核对，本轮未访问线上）

```bash
ufw allow 22,80,443/tcp && ufw deny 3000 && ufw enable
ss -tlnp   # 确认 3000 只绑 127.0.0.1
chmod 600 /var/www/peiruman-mall/.env && chmod 600 /var/www/peiruman-mall/prisma/*.db
apt install -y fail2ban sqlite3 && systemctl enable --now fail2ban
# SSH 改密钥登录后：/etc/ssh/sshd_config PasswordAuthentication no && systemctl restart ssh
pm2 startup && pm2 save   # 单实例 fork，禁止 cluster
npm audit --omit=dev      # 在服务器跑，确认依赖
# 备份加密异地（示例）：age 加密后 rclone 到对象存储，密钥与服务器分离；季度恢复演练
# 确认 AUTH_SECRET 非占位且>=32位随机；确认后台已配 MP Webhook Secret 与 WhatsApp App Secret
# 删演示代理/改默认密码；Cloudflare 开启后源站只允许 CF IP 回源
```

## 回归测试（本地，2026-12-22）

- `npx tsc --noEmit` 通过；`npm run build` 通过（本地 .env secret 为占位词时需随机 secret 构建，线上 secret 须非占位）。
- 本地生产服务冒烟（临时测试库，schema 同步副本）：首页/​parceiros/​revenda 200；未登录钱包 401；未授权 admin API 403；未登录 /admin/financeiro 307 跳登录；伪造 MP webhook 503（未配 secret 拒绝）；伪造 WhatsApp webhook 503；查单不存在 404；跨站 Origin CSRF 403；错误密码登录 401；安全头齐全（HSTS/nosniff/COOP/CSP+Report-Only）。
- 未测：真实 Pix 支付/退款（已于 12-21 实测，本轮未改已配置路径）、并发资金实测（代码事务+抢占，未跑并发脚本）、真机手机导航、TOTP 真机绑定（RFC 向量已验）。

# PEIRUMAN 安全审计（2026-12-19）

范围：认证授权、SQL注入、XSS、CSRF、文件上传、密钥、限流、依赖、安全头、会话、SSRF。
结论：无未修复的高危/严重漏洞；下列已修复项均已实测。剩余为上线配置事项（非代码漏洞）。

## 已修复

### 高危
1. **Next.js 14.2.18 中间件鉴权绕过（CVE-2025-29927）**：伪造 `x-middleware-subrequest` 头可绕过 middleware，后台页面鉴权失效。已升级 **next 14.2.35**。实测：带伪造头访问 /admin 仍 307 跳登录。

### 中危
2. **CSRF**：原仅靠 SameSite=Lax。已加 middleware 同源校验：带登录 cookie 的写请求 Origin 必须与 Host 一致（支付 webhook 除外，走签名）。实测：跨站 Origin 调 /api/admin 返回 403，同源正常。
3. **订单/退货/草稿单号可预测**：`Math.random` 3-4 位。已改 `crypto.randomBytes(4)`（8位十六进制），配合邮箱核验防枚举。
4. **SSRF**：后台配置的 AI/人脸服务地址可指向内网。已加 `src/lib/safeUrl.ts`：仅 https 公网域名，禁 localhost/内网 IP/IPv6 字面量。
5. **限流覆盖不全**：礼品卡查询（防爆破卡号）、评价、订阅、数据请求、购物车、上传已纳入限流；限流表加清理防内存膨胀。

### 低危
6. **安全头缺失**：新增 HSTS、CSP（frame-ancestors/base-uri/object-src/form-action）、X-Permitted-Cross-Domain-Policies。实测响应头齐全。
7. **verifyPassword 长度不一致抛错**：异常哈希可致登录 500。已加长度守卫。
8. **种子默认密码**：seed 支持 `ADMIN_PASSWORD` / `DEMO_AGENT_PASSWORD` 环境变量覆盖，上线时注入强密码。

## 检查通过（无漏洞）
- SQL注入：全部 Prisma 参数化，仅 health 用模板字面量 `SELECT 1`，无拼接。
- XSS：React 默认转义；dangerouslySetInnerHTML 仅条码 SVG 与像素脚本，像素 ID 已正则白名单校验。
- 越权：admin/agent/account 接口全部服务端校验角色；代理数据按 agentId 隔离；证件图/发票/税务接口均 admin-only；注册不能自选 admin。
- 文件上传：登录+角色校验、魔数校验、大小限制、随机文件名、图片转 WebP 去 EXIF、不收 SVG。
- 会话：httpOnly + SameSite=Lax + 生产 Secure；scrypt 哈希；改密 tokenVersion 使旧会话失效；登录失败锁定。
- 密钥：无 NEXT_PUBLIC 密钥；后台只回传"是否已配置"不回传值；.env 在 .gitignore。
- 支付 webhook：Mercado Pago x-signature HMAC 校验。
- 找回密码：防枚举、token 单次消费、2 小时过期。

## 依赖
- `npm audit` 在本环境被 registry 策略拦截（403），未能在线跑；已手动核对版本并升级 Next 至 14.2.35（14.2 线最新安全版）。上线后在服务器跑一次 `npm audit` 确认。

## 上线时必须配（配置事项）
1. 强随机 `AUTH_SECRET`（生产未配直接拒绝启动）、改管理员密码、删演示代理账号。
2. HTTPS + Cloudflare（挡 DDoS/机器人）；反向代理须正确传 Host 与 X-Forwarded-For（限流/登录锁定依赖真实 IP，勿让客户端直连源站伪造）。
3. 服务器防火墙只开 80/443/SSH（SSH 密钥登录、禁密码）；系统与依赖定期更新。
4. 每日异地备份数据库（已有 backup 脚本，需配异地存储并演练恢复）。
5. 密钥（Mercado Pago/SMTP/NF-e/人脸）只放服务器 .env，权限 600；后台设置里存的密钥在数据库中为明文，数据库文件权限须收紧。
6. 正式域名配 MAIN_HOSTS 与 NEXT_PUBLIC_SITE_URL，代理子域名通配 DNS+证书。

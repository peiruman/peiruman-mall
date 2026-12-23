# A2 生产只读检查证据摘要（2026-12-23，R-A13/R-A14/R-A16 公开面部分）

> 范围与纪律：**只读、未登录、未改任何配置、未下单/未付款**。仅对公开 URL 发
> `curl -I` / `curl GET`（首页、商品详情、`/api/health`、robots/sitemap、敏感路径状态码）。
> 检查时间：2026-12-23 00:53–00:55 America/Sao_Paulo（03:53 UTC）。
> 结论分三档：✅ 公开面已核实 / ⚠ 观察到风险或待切 / ❓ 本方法无法核（须 VPS/后台核对）。

## 一、可用性与跳转 ✅

| 检查 | 结果 |
|---|---|
| `GET https://peiruman.com.br/` | 200，HTML 约 1.14 MB，约 2.6s（经沙箱代理，耗时仅供参考，非巴西用户真实耗时） |
| `HEAD https://www.peiruman.com.br/` | 200（www 未跳转到裸域，两者都直接服务；SEO 上建议统一主域，属优化项非安全项） |
| `HEAD http://peiruman.com.br/` | 301 → `https://peiruman.com.br/` ✅ |
| `GET /api/health` | 200 `{"ok":true,"db":"up","ts":"2026-12-23T03:53:37.630Z"}` ✅ 应用与 DB 当时均活 |
| `HEAD /robots.txt`、`/sitemap.xml` | 均 200 ✅ |
| `HEAD /admin`、`/conta`、`/parceiros`（未登录） | 均 200（返回登录/落地页 HTML，状态码本身不能证明权限隔离；隔离须登录态实测 ❓） |
| `HEAD /.env`、`/.git/config` | 均 404 ✅ 敏感文件未公开 |

## 二、安全响应头（首页/www/health/robots/sitemap 一致）✅/⚠

实测响应头（节选，原文）：

```
Server: nginx/1.24.0 (Ubuntu)                      ⚠ 暴露 nginx 版本号（建议 server_tokens off）
Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate
X-Content-Type-Options: nosniff                    ✅
Referrer-Policy: strict-origin-when-cross-origin  ✅
Permissions-Policy: camera=(self), microphone=(), geolocation=()  ✅
Strict-Transport-Security: max-age=31536000; includeSubDomains     ✅（无 preload，可选）
Cross-Origin-Opener-Policy: same-origin           ✅
X-Permitted-Cross-Domain-Policies: none           ✅
x-pathname: /                                     ⚠ 内部路由头外露（低风险，建议生产去掉）
Content-Security-Policy: frame-ancestors 'self' https://*.facebook.com https://*.instagram.com;
  base-uri 'self'; object-src 'none'; form-action 'self'           ✅ 已有强制 CSP（窄版）
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline'
  'unsafe-eval' https://www.googletagmanager.com … https://sdk.mercadopago.com …;
  img-src 'self' data: blob: https://*.susercontent.com …; connect-src 'self'
  https://viacep.com.br … https://api.mercadopago.com …; frame-src …; media-src …;
  worker-src 'self' blob:; manifest-src 'self'; frame-ancestors …; base-uri 'self';
  object-src 'none'; form-action 'self' https://*.mercadopago.com … https://wa.me
                                                  ⚠ 宽版 CSP 仍是 Report-Only，未切强制（R-A14 未完成）
```

要点：

- **无 `X-Frame-Options`**，但强制 CSP 的 `frame-ancestors` 已覆盖点击劫持防护（现代浏览器）✅。
- Report-Only 中 `script-src` 含 `'unsafe-inline' 'unsafe-eval'`：切强制前须确认 Next/GTM/MP SDK
  依赖，并收集 Report-Only 违规报告观察期证据；**本次未观察到报告收集端点是否在收** ❓。
  观察期无误报后再把宽版切为强制（R-A14），切换后全站冒烟（支付/像素/WhatsApp 跳转）。
- 无 `Set-Cookie` 出现在未登录首页响应中，故 **cookie 的 Secure/HttpOnly/SameSite 本次无法核** ❓（须登录态或代码审查核）。

## 三、TLS ⚠/❓

- `curl --tlsv1.2` 与 `--tlsv1.3` 均 200、校验通过 ✅（两种协议版本都可用）。
- **真实证书颁发者/到期日无法核** ❓：本次出口经沙箱代理做 TLS 拦截，看到的是代理 CA
  签发的证书（非生产 Let's Encrypt 等真实证书），到期日显示无意义。须在 VPS 上
  `openssl x509 -noout -dates` 或业主浏览器点锁图标核对，并确认自动续期（certbot timer）。
- TLS 1.0/1.1 是否禁用、弱加密套件、OCSP stapling：同理无法经代理可靠核 ❓（部署样例
  `deploy/nginx.conf.example` 写的是 TLSv1.2+，但生产实际配置未核）。

## 四、公告 / Pix / 免邮三处一致性（R-A16 公开面）✅（结账处 ❓）

同一时刻抓取首页与商品详情页 `/produto/meia-poa-renda`，文案一致：

| 位置 | 实测文案 |
|---|---|
| 首页顶部公告 | `2% OFF no Pix · frete grátis acima de R$ 99` |
| 首页信任条 | `-2% no Pix desconto à vista` / `R$ 99,00 frete grátis` |
| 首页商品卡 | 例 `R$ 26,90 … R$ 26,36 no Pix (-2%)`（26.90×0.98=26.362 ✓ 四舍五入正确） |
| 首页特惠区 | `preços especiais e 2% OFF no Pix`，卡片同为 `-2%` |
| 商品详情公告/描述/FAQ/价格 | `2% OFF no Pix · frete grátis acima de R$ 99`；`Pix com 2% de desconto`；`R$ 24,40 no Pix (-2%) ou R$ 24,90`（24.90×0.98=24.402 ✓）；`Frete grátis acima de R$ 99` |

结论：**公告、首页卡片、详情页三处 Pix 2% 与满 R$99 免邮一致**，与记忆中「Pix 现 2%」吻合。
**结账页实收金额是否同样 2% 本次无法核** ❓（需登录+下单流程，属真实资金前置测试，
须业主确认后小额实测；不得以公开页一致冒充结账一致）。后台配置值本身亦未核 ❓。

## 五、其他公开面观察

- 首页 HTML 约 1.14 MB 偏大（内嵌数据多），巴西移动网络首屏可能慢 ⚠（性能优化属后续阶段，
  本次经代理耗时不可作数；生产性能未测，不得标记通过）。
- 商品图仍引用 Shopee CDN（CSP `img-src` 含 `*.susercontent.com`/`*.shopee.com.br`），
  与已知待办「图片迁回服务器/CDN」一致 ⚠。
- 页脚公开公司主体与 CNPJ（正常合规展示，非泄露）。

## 六、本方法无法核清单（R-A13 剩余，须 VPS/后台逐项留档）

ufw 规则、3000 端口是否对公网关闭、`.env`/DB 文件权限 600、fail2ban、SSH 是否仅密钥登录、
`AUTH_SECRET` 强度、MP Webhook Secret / WhatsApp App Secret 是否已配（只核「已配/未配」不看值）、
演示账号是否清理、Cloudflare 是否仅 DNS-only 及回源限制、真实证书到期与自动续期、
cookie 安全属性、登录态权限隔离（代理看不到商家后台/成本价）、备份 cron 最近成功时间、
`npm audit` 结果。以上逐项命令输出/截图留档后，R-A13 才算完成；本次只完成公开面部分。

## 七、复现命令（只读）

```bash
curl -sS -I https://peiruman.com.br/
curl -sS -I http://peiruman.com.br/
curl -sS https://peiruman.com.br/api/health
curl -sS https://peiruman.com.br/ | grep -o '2% OFF no Pix[^<]*' | head
curl -sS https://peiruman.com.br/produto/meia-poa-renda | grep -o 'no Pix (-2%)' | head
curl -sS -o /dev/null -w '%{http_code}\n' -I https://peiruman.com.br/.env
```

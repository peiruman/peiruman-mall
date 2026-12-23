# 注册验证邮件收不到深查（2026-12-22）

## 结论
后台测试邮件成功说明 SMTP 服务器/账号/API Key/发件域名/STARTTLS 基本通。两条路径共用同一 `sendMail` + `mailConfig`（键名 smtpHost/smtpPort/smtpUser/smtpPassword/smtpFrom/smtpSecure 与后台表单、白名单一致），注册路径 await 发送、邮箱转小写、令牌生成在发送前。

差异与最可能原因：
1. 测试邮件收件人是管理员邮箱，注册邮件收件人是注册邮箱；收件方垃圾箱/抑制/拼写只影响注册邮件。
2. 账号已注册但未验证时，旧代码重复注册直接报 CPF/邮箱已注册，**不再发验证邮件**（死胡同）。已修：同邮箱未验证时自动重发（60 秒冷却、每日 10 封），提示查收件箱和垃圾箱或登录点重发。
3. 旧验证邮件含 spam/lixo 字样且长令牌链接重复出现两次，更易进垃圾箱。已改：主题葡语、去掉 spam 字样、只保留按钮链接一次、加 Reply-To（客服邮箱）。

## 新增后台邮件诊断
系统设置 → 邮件诊断/发送测试邮件 →「一键邮件诊断」：
- SMTP 是否配置完整（服务器/账号/API Key 是否已设置不回显/发件邮箱/发件域名/端口加密），Resend 账号必须 resend、587+STARTTLS、465+SSL=1。
- 近 24 小时验证邮件 sent/failed/demo 计数；无记录=注册没触发发送。
- 最近 20 条发送记录：状态、用途、收件人、时间、原始错误+中文翻译。
- 测试邮件可发到指定邮箱，失败显示中文翻译+原始错误。
判断法：诊断里 verify_email=sent 但收不到 → 查垃圾箱/Resend 后台该收件人投递记录（抑制/退信）；failed → 看中文翻译；demo → SMTP 没配上；无 verify 记录 → 注册被已注册/CPF/验证码拦下没触发。

## 本地 mock 全测（未真实发信）
- tsc 通过；build 通过；本地生产首页 200。
- mock SMTP + 复制库：全新注册 emailVerificationSent=true，mock 收到验证邮件（From no-reply@peiruman.com.br、Reply-To 客服邮箱、主题葡语、令牌链接只出现 1 次、无 spam 字样），EmailOutbox verify_email=sent。
- 重复注册（已注册未验证）：自动重发 verificationResent=true，mock 收到；60 秒内再注册不重发并提示登录点重发。
- 后台 mail.diagnose 返回配置检查+verify24h sent 计数+最近记录；mail.test 到指定邮箱成功。

## 部署
含此前全部。仍需先跑幂等加列脚本（退款字段，不要 db push）：
`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`（解压覆盖后执行）。
部署后：系统设置点一键邮件诊断看最近 verify_email 记录；用未注册邮箱注册测试；已注册未验证账号登录账户页点重发。

# CPF找回账号 2026-12-22
- 登录页入口改「忘记邮箱/密码？CPF找回」→ /conta/recuperar 双模式：邮箱找回 / CPF·CNPJ证件找回。
- 输入注册CPF/CNPJ → 重置链接发注册邮箱，页面只显示打码邮箱（如 p***@gmail.com）。
- 限流：同IP+标识60秒冷却、每小时3次；未知证件统一提示不暴露存在性。
- 后台客户CRM搜索支持CPF/CNPJ（含未下单注册会员）。
- 本地mock实测：CPF找回返回 maskedEmail=p***@gmail.com；冷却重复与未知CPF只回统一提示；首页/找回页200；tsc+build通过。
- 部署：解压后 cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman（幂等，不要db push）。

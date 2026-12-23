# 代理申请及实名认证重构（2026-12-22）

## 四页规划
- 宣传页：/parceiros（已有，未动）
- 申请页：/agent/identidade 五步向导（本次重构）
- 工作台：/agent 代理后台（顶栏新增回商城首页，Logo 点击回首页，手机端 flex-wrap 不溢出）
- 代理专属商城：/loja/[slug]（未实名不公开，服务端门禁已有）

## 真实实现
- 五步：了解合作（分阶段权限表）→ 选 CPF/CNPJ（大卡片，选中黑框+勾，文字可见）→ 填资料传证件（动态表单：个人正反面 / 公司 Cartão CNPJ+Contrato Social+法人正反面；拍照 capture / 相册 / 预览 / 重传；校验位预检并明示不等于真实性）→ 身份核验（自拍摄像头/上传 + LGPD 同意）→ 协议确认提交（真实上传进度条 XHR onprogress，失败保留资料可重试）。
- 进度条第 X 步/共 5 步，可点回已走步骤，上一步按钮；草稿 localStorage + 服务端 application.draft 双存续填（证件图片不进草稿）。
- 七状态：尚未提交/草稿/正在审核/需补充资料/已通过/未通过/权限暂停（lib/agentApplication.ts 单一口径）；未提交/草稿中性色，失败/暂停才红；失败与需补充显示原因，可重新申请；实名+人脸双通过自动开通（status approved+子域名+首次改密）并站内通知，驳回/需补充也通知。
- CPF/CNPJ 脱敏显示（申请页、商家后台代理列表）；pending/bronze 等中葡标签（青铜代理/Bronze、审核中/Em análise 等）；代理菜单去 Emoji。
- 分阶段权限服务端校验：未实名可看商品库/规则/收益算法/预览/保存装修草稿（store.update、section.save 放行草稿，店铺不公开）；正式铺货/公开店铺/绑域名/销售/提现 needApproved 拦截，权限暂停（frozen/banned）单独拦截码 SUSPENDED。
- 证件非公开链接：存库 data URL，后台 /api/admin/identity-image 权限校验 + CSP sandbox + 查看写操作日志 admin.identity.view。
- 提现 Pix 键修改二次验证：已开通 + 登录密码校验 + 商家审核（pendingPixKey，审核前旧键提现）。
- LGPD 隐私页具体化：目的/合法依据/生物数据同意/共享服务商/保存期限/权利/删除申请，中葡双语。

## 依赖第三方（未接入，不冒充）
- 人脸活体/比对服务商（Unico/idwall/CAF/Serpro Datavalid）未接入：去掉正视/眨眼/转头自勾复选框，明确标注商家人工对照审核，绝不自动通过；face.ts 已留服务商接口（后台 faceProvider/faceApiKey/faceEndpoint 配置后系统判定，分数+活体双过才自动通过）。
- 证件真实性核验（政府库比对）未接入：校验位只查号码格式，真实性靠人工看证件照。

## 未完成/后续
- 证件文件字段级加密存储未做（现存库 + 权限 + 日志；建议 DB 文件 600 + 加密异地备份，量大后迁对象存储）。
- LGPD 合规文本需巴西当地律师确认。
- 真机手感（iPhone Safari 拍照/安全区）未测，320-430px 为布局算术审计（卡片 min-w-0、按钮 flex-wrap、顶栏 flex-wrap）。

## 测试（临时库 + 本地生产服务，26/26）
代理/管理员登录、草稿保存、未实名铺货 403、装修草稿放行、Pix 改键未实名锁定、证件提交、自拍提交无复选框走人工、需补充、驳回无原因拦截、实名通过、人脸通过、自动开通+子域名、站内通知≥2、Pix 改键无密码 403 PASSWORD_REQUIRED、有密码进待审核且旧键保留、权限暂停 SUSPENDED、证件图后台可看且留日志、首页/宣传页/申请页/隐私页 200、申请页含回首页入口。tsc 通过，build 通过（本地需 AUTH_SECRET 非占位），加列脚本幂等连跑两次。

## 部署
解压覆盖后：`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`（幂等加列含 AgentProfile.applicationDraftJson/applicationStep/draftUpdatedAt，不要 db push）。

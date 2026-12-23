# 手机订单页上滑 + 订单删除/回收站 + 买家权限核查（2026-12-22）

## 1) 手机个人中心/我的订单无法上滑
根因（截图右侧订单卡被裁切佐证）：个人中心 grid 的 aside 菜单项未设 `min-w-0`，
横滑菜单（flex nowrap pills）把整页撑宽于视口，`overflow-x: clip` 裁掉右侧，iOS 上表现为拉不动/内容被截。
另：汉堡抽屉滚动锁 `overflow:hidden` 恢复逻辑依赖旧值，导航后有残留风险。
修复：
- conta grid 改 `grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)]`，aside `min-w-0 max-w-full`，
  菜单/订单筛选横滚区 `max-w-full pm-rail`（无拉条），订单卡 `min-w-0 max-w-full`、单号 `break-all`。
- Header 抽屉关闭/路由变化时强制清空 body/html overflow，绝不残留滚动锁。
- globals 手机端 `html,body{overflow-y:auto}` 兜底（未加 touch-action，避免误伤横滑区）。

## 2) 订单删除
- 后台订单管理（仅超级管理员，`canDelete` 服务端判定，运营/客服看不到入口、调接口 403）：
  单删（展开订单「🗑️ 删除此订单」）+ 勾选「🗑️ 批量删除」，均有确认弹窗。
  软删除进「🗑️ 回收站」标签，可「♻️ 恢复此订单」；已删订单不出现在其它阶段/客户列表/代理列表/
  后台看板计数/客户CRM/报表/导出CSV。删除/恢复写操作日志（谁删、何时、原因）。
- 拦截（禁止删，先走流程）：已付款未退款（先点「退款给客户」）、已开真 NF-e 发票或发票取消失败/超窗、
  佣金已被代理提现、售后进行中、迟到付款待退款。演示发票不拦截。
- 删未付款单：先释放库存预留（回库存/销量/优惠券次数）、冲回未提现佣金、恢复钱包/礼品卡抵扣（幂等），
  订单落 cancelled，恢复回来也不会变成可付款单。
- 客户「我的订单」：已取消/已退款订单有「🗑️ 删除记录」按钮（确认弹窗），仅隐藏本人列表/计数，
  后台与财务记录不受影响；已付款等状态接口拒绝（400）。
- 新字段 Order.deletedAt/deletedBy/deleteReason/customerHiddenAt，
  由幂等脚本 `node prisma/add-refund-fields.js` 加列（连跑两次验证幂等）。

## 3) 普通买家权限核查（mock 实测）
- 买家登录后访问 /admin、/admin/pedidos：中间件跳回首页（189 字节跳转页，无后台内容）；
  /agent、/agent/pedidos：跳 /conta 登录页。未登录 /admin 跳 /conta?next=/admin。
- 买家 POST /api/admin、/api/agent：403 Sem permissão。
- 个人中心切换按钮：商家后台仅 role=admin 显示、代理后台仅 role=agent 显示，
  普通买家只看到「成为代理」招募入口。用户截图登录的是 admin 账号，故能看到商家后台，属正常。

## 本地 mock 测试（临时库 /tmp/pm-test.db + next start，真实 API）
24 项断言 22 直接通过，另 2 项为断言写法问题（买家 /admin 跳首页而非 /conta，人工核对确认被拒），
实际功能全过：买家页面/API 被拒、客户删已取消成功/删已付款 400、运营删 403、
超管删已付款/已开票拦截、批量删 2 成 1 拦、删后客户列表不显示、回收站恢复后重现、
冒烟 /、/conta、/parceiros、/produtos 200。
落库核对：未付款单软删后 stock 5→6、salesCount 3→2、钱包余额恢复 5（扣2退2）、
deletedAt/deletedBy 已记、操作日志 delete×2/bulkDelete/restore 齐全。
tsc 通过；build 通过（本地 .env AUTH_SECRET 为占位值，构建时用临时随机值覆盖，线上不受影响）。
未测真机 iOS 手感。

## 部署
解压覆盖后（幂等加列，不要 db push）：
`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`
部署后核查：手机个人中心能上滑且右侧不裁切；后台订单勾选那 3 个测试单批量删除
（已付款那单若已退款可删，未退款会被拦截先退款）；回收站可恢复；
客户我的订单已取消/已退款可删记录。

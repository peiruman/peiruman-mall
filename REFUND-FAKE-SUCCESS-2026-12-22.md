# 退款假成功排查修复（2026-12-22）

## 根因（用户确认 MP 后台无退款记录、后台显示成功）
订单管理页「退款」按钮走 `order.update status=refunded`，旧代码**只改本地订单状态、
扣佣金、恢复钱包/礼品卡，从未调用 Mercado Pago 退款 API**（注释写「MP 部分商家线下/接口退」）。
所以后台显示已退款，MP 无记录、钱没退。退货售后 `return.review` 本身有真调 MP 并在失败时回滚。

其他假成功路径一并修复：
- 已付款订单点「取消」只改状态不退 MP → 现在拦截，提示走退款。
- 未付款订单也能点退款标已退款 → 现在拦截（未付款请取消），按钮只对已付款显示。
- 迟到付款「人工退款完成」只标记 → 现在真调 MP，成功才标记。
- `refundPayment` 旧版 HTTP 200 即成功，不看 MP 状态；`already_refunded` 报错文案即成功
  → 现在按 MP 状态判定：成功状态才 ok，pending/未知返回处理中不标成功，failed 明确报错；
  already_refunded 必须回查 MP 确认已退才算成功。
- MP 部分退款（partially_refunded）旧版因含 refunded 子串会被标全额已退款 → 现在单独处理不标全额。

## 修复
- 手动退款：先真调 MP（金额=订单 MP 实付 total，钱包/礼品卡另行恢复，幂等键 refund-order-订单号），
  成功才改状态/扣佣/恢复余额/取消发票/通知顾客；失败 502、处理中 202，均不改状态并写操作日志。
- 已假成功订单补退：订单已标记已退款但无 MP 退款ID 时，后台订单详情红色警告 +
  「补退到 Mercado Pago」按钮，真调 MP 补退（固定幂等键，已退过经回查确认不双退）。
- 退货退款：失败/处理中回滚不标已退款；成功保存 MP 退款ID/状态到退货单与订单，后台两处显示；
  无退款ID 的已退款退货单红色警告 + 原有补退按钮。
- 新增字段（部署跑幂等脚本 `node prisma/add-refund-fields.js` 只加列）：Order.refundId/refundStatus/refundAmount/refundedAt，
  ReturnRequest.mpRefundId/mpRefundStatus。
- 日志：`[MP refund]` 服务端日志含金额/模式/状态/退款ID；操作日志 admin.order.refund.failed/repair、
  admin.return.refund.failed。

## 验证
- mock fetch 8/8：MP成功、HTTP200 pending 不假成功、HTTP200 failed、MP报错、
  already_refunded 回查未退不假成功/回查已退才成功、生产 DEMO 不假成功、超额拦截。
- tsc + build + 本地冒烟（见交付报告）。未真实退款。

## 部署注意
本包新增数据库字段，部署命令需在 build 前加 `node prisma/add-refund-fields.js`（幂等只加列，不要用 db push 以免其他 schema 漂移警告卡住）。
部署后：打开那张测试订单详情，点红色「补退到 Mercado Pago」，成功后显示退款ID，
再到 MP 后台核对退款记录与到账（Pix 原路退回通常较快，信用卡以发卡行入账为准）。

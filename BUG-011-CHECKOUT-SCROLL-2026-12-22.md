# BUG-011 结账页手机滚动回弹（2026-12-22）
- 严重程度：中。复现：iPhone Safari 结账页往下滚，页面弹回上方。
- 根因：吸顶 Header 下滑 >160px 时隐藏手机搜索/代理条/图标分类（约180px在流高度），页面总高度突变，iOS 滚动锚定/钳制致回弹，scrollY 跌破滞回阈值又展开，形成振荡。另 html+body 双 overflow-y:auto 形成双滚动容器；结账摘要手机端 sticky 亦加重。
- 修复：手机搜索/代理/分类移出吸顶区随页面自然滚走，只吸顶主栏+桌面导航，滚动只加阴影不收缩高度；删除双 overflow-y:auto；摘要仅 md 以上 sticky。
- 备份：backups/bug011-20261222/source-head.tar.gz + backups/2026-12-23-022928 数据库备份。
- 测试：tsc 通过；npm test（临时库+build+核心7/7+Playwright E2E 20通过2跳过0失败），新增 tests/e2e/checkout-scroll.spec.ts 手机结账滚动高度稳定不回弹通过，截图 test-results/screenshots/checkout-scroll-mobile.png。
- 未测试：iOS Safari 真机（部署后真机验收）。

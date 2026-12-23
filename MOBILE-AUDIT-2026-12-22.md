# 手机端安卓/iOS专项检查 2026-12-22

## 检查范围
320/360/375/390/430px 宽度算术审计、iOS 安全区、安卓 Chrome 地址栏（dvh）、顶栏 Logo/搜索/语言、底部导航遮挡、商品网格、详情购买条、结账表单、后台手机菜单。本地 tsc+build+生产冒烟（首页/parceiros/produtos/checkout 200）。未测真机手感。

## 发现并修复
1. **iOS 安全区未启用**：viewport 缺 `viewport-fit=cover`，`env(safe-area-inset-bottom)` 在 iPhone 上为 0，底部导航/购买条贴 Home 条。已加，冒烟确认 meta 输出 `viewport-fit=cover`。
2. **详情购买条遮挡页脚内容**：body 只留底部导航高度，购买条再压一层。BuyBox 加手机端 spacer。
3. **结账优惠券/礼品卡输入框 320px 溢出**：flex-1 无 min-w-0。已加 min-w-0+44px 高，按钮 shrink-0。
4. **结账地址第三行（区/城市/州）320px 挤压**：改 `1fr 1fr 76px`，州选择器定宽。
5. **后台手机顶栏换行三排、吸顶吃屏**：改单行横滑（pm-rail 无拉条），主区内边距收紧，底部安全区留白。
6. **底部导航标签 320px**：加 truncate 防溢出（每项 64px）。
7. **搜索下拉遮盖分类导航且 Esc 不关闭**：加 Esc 关闭、点击外部关闭。
8. **搜索放大镜图标太小**：⌕ 字符换 22px SVG，按钮 type=submit。
9. **视频区卡片留白大**：卡宽上限 220/260px、去掉 max-h 造成的比例拉伸留白，9:16 保持。
10. 全局：text-size-adjust 100%（防 iOS 横屏放大字）、tap-highlight 透明。

## 已确认正常（未改）
- 顶栏 320px 子页面：返回40+菜单40+账户44+购物车44+间距，Logo 余约104px 不重叠；语言切换在搜索行右侧。
- 商品网格手机 2 列，320px 卡宽约138px；新品/热销/特惠 12 个多排。
- 底部导航五项+中间代理突出，body 留白防遮挡，WhatsApp 钮上移，Cookie 横幅在底栏之上。
- 输入框 16px 防 iOS 聚焦自动放大；抽屉/下拉用 100dvh/70dvh 适配安卓地址栏伸缩。
- 后台宽表格容器内横滑，不撑破页面；后台菜单手机横滑。

## 部署
解压覆盖后：`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`（加列脚本幂等，不要 db push）。

# 代理退出登录修复（2026-12-22）

## 问题
代理手机端点右下角「我的」（/agent/conta）只有「退出所有其他设备」，点了像没用，没法退出登录。

## 根因
1. 「我的」页根本没有普通「退出登录」按钮，退出只藏在顶栏抽屉菜单/桌面顶栏。
2. 「退出所有其他设备」原设计是本机保持登录、只失效其他设备，点了页面无可见变化，用户以为无效。
3. 管理员预览代理后台时该按钮被 readOnly 禁用，点击完全无反应（用户当时正是 admin 账号在看代理页）。

## 修复
- 代理「我的」页底部新增明确大按钮「退出登录 / Sair da conta」（只退本机，清 cookie 跳 /conta?tab=login），中葡双语，52px 高。
- 「退出所有设备」改为含本机全部失效：POST /api/auth/logout-all {includeCurrent:true} → tokenVersion+1 全部旧 token 失效 + 清 cookie，前端跳登录页，点了必有结果。商家后台默认调用（不带 includeCurrent）仍是只退其他设备、本机换新 cookie 不掉线，语义不变。
- 管理员预览模式：改邮箱/改密仍禁用（不误改代理账号），但退出登录/退出所有设备可用，确认框与页面文案明确「退的是管理员本人账号，不影响代理账号」。
- 清 cookie 加固：lib/auth 新增 clearAuthCookie()，与登录 setAuthCookie 用相同 path/sameSite/secure 属性覆盖删除（Max-Age=0），避免 HTTPS 反代下属性不一致浏览器不认。/api/auth/logout 改用它（商家/客户/代理共用同一接口，一并受益）。
- 商家外壳（AdminShell 顶栏+抽屉）退出：接口失败不再假装成功跳转，提示检查网络重试。客户个人中心设置页已有「退出登录」按钮，走同一接口。

## 本地 mock 测试（临时库 + 演示账号，生产 build 起本地服务）
- 代理登录 → /agent/conta 含「退出登录」「退出所有设备」按钮（中文）✓
- 代理普通退出 → Set-Cookie pm_auth 清空 Max-Age=0，/api/auth/me = null ✓
- 代理双设备登录 → 退出所有设备（含本机）→ 两个旧 token 全部失效 + 清 cookie ✓
- 商家默认退出其他设备 → 本机新 cookie 仍登录、其他设备失效；再普通退出 → me=null ✓
- 管理员预览 /agent/conta → 退出按钮与「管理员本人账号」文案在页 ✓
- 未登录调 logout-all → 403；首页/登录页/parceiros 冒烟 200 ✓
- tsc --noEmit 通过；npm run build 通过。未测真机。

## 部署
解压覆盖后：`cd /var/www/peiruman-mall && node prisma/add-refund-fields.js && npm run build && pm2 restart peiruman`
（add-refund-fields 幂等，不要 db push；本包含此前全部工作，取代更早所有包/命令。）
部署后核查：手机代理「我的」页底部点「退出登录」应回登录页；「退出所有设备」确认后回登录页且其他设备登录失效。

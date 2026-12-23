// 商家后台页面服务端权限守卫：菜单隐藏不等于无权限访问，
// 子页面查数据前必须先过守卫（权限点定义见 pricing.ts PERMISSIONS，
// 页面→权限映射与 admin/layout.tsx 菜单 PERM_OF 保持一致）。
import { redirect } from "next/navigation";
import { getCurrentUser } from "./auth";
import { hasPermission } from "./pricing";

// 无权限时跳回看板（不渲染该页任何数据）；返回当前管理员用户供页面复用。
export async function requirePermission(perm: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/conta");
  if (user.role !== "admin" || !hasPermission(user, perm)) redirect("/admin");
  return user;
}

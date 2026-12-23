export const metadata = { robots: { index: false, follow: false } };
import AdminB1Shell from "@/components/AdminB1Shell";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { getLang } from "@/lib/i18n";
import { ADMIN_CENTERS, ADMIN_SEARCH_EXTRAS } from "@/lib/adminNav";
export const dynamic = "force-dynamic";
// B1：十大中心二级菜单（结构见 src/lib/adminNav.ts，全部沿用旧路由）；
// 权限过滤与改版前 PERM_OF 逐项等价：员工子账号只看到自己权限内的菜单（超级管理员全看）。
// 通知中心/帮助中心/账号安全不在 PERM_OF 里 = 所有管理员可见（账号安全是本人账号，不受权限过滤）。
// 看板 /admin 同理不在表内。
const PERM_OF: Record<string, string> = { "/admin/produtos": "products", "/admin/categorias": "products",
  "/admin/estoque": "products", "/admin/precos": "pricing", "/admin/pedidos": "orders",
  "/admin/devolucoes": "support", "/admin/avaliacoes": "support", "/admin/clientes": "support",
  "/admin/agentes": "agents", "/agent": "agents", "/admin/homepage": "homepage", "/admin/parceiros": "settings", "/admin/real-life": "homepage",
  "/admin/marketing": "marketing", "/admin/materiais": "marketing", "/admin/cupons": "marketing",
  "/admin/promocoes": "marketing", "/admin/crescimento": "marketing", "/admin/financeiro": "finance",
  "/admin/relatorios": "finance", "/admin/fiscal": "finance", "/admin/frete": "settings",
  "/admin/pagamentos": "settings", "/admin/dominio": "settings", "/admin/conformidade": "settings",
  "/admin/configuracoes": "settings", "/admin/risco": "system", "/admin/sistema": "system", "/admin/logs": "system" };
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/conta?next=/admin");
  if (user.role !== "admin") redirect("/");
  const zh = getLang() === "zh";
  const canSee = (href: string) => { const perm = PERM_OF[href]; return !perm || hasPermission(user, perm); };
  const centers = ADMIN_CENTERS.map(c => ({
    id: c.id, icon: c.icon,
    title: zh ? c.zh : c.pt, titleAlt: zh ? c.pt : c.zh,
    items: c.items.filter(i => canSee(i.href)).map(i => ({
      href: i.href, label: zh ? i.zh : i.pt, labelAlt: zh ? i.pt : i.zh, kw: i.kw, gold: i.gold,
    })),
  })).filter(c => c.items.length);
  const searchExtras = ADMIN_SEARCH_EXTRAS
    .filter(e => !e.perm || hasPermission(user, e.perm))
    .map(e => ({ href: e.href, label: zh ? e.zh : e.pt, labelAlt: zh ? e.pt : e.zh, kw: e.kw, center: zh ? e.centerZh : e.centerPt }));
  return <AdminB1Shell zh={zh} email={user.email} centers={centers} searchExtras={searchExtras}>{children}</AdminB1Shell>;
}

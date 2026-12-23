export const metadata = { robots: { index: false, follow: false } };
import AdminShell from "@/components/AdminShell";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/pricing";
import { getLang } from "@/lib/i18n";
export const dynamic = "force-dynamic";
// 十个管理中心分组（中葡双语），每项入口齐全；权限过滤见 PERM_OF
const GROUPS: [string, string, [string, string, string][]][] = [
  ["1 · 运营数据", "1 · Dados", [["/admin", "📊 数据看板", "📊 Painel"], ["/admin/relatorios", "📈 渠道与对账", "📈 Canais e conciliação"]]],
  ["2 · 商品管理", "2 · Produtos", [["/admin/produtos", "🛍️ 产品/SKU", "🛍️ Produtos/SKU"], ["/admin/precos", "🏷️ 价格体系", "🏷️ Preços"], ["/admin/categorias", "🗂️ 类目管理", "🗂️ Categorias"]]],
  ["3 · 订单管理", "3 · Pedidos", [["/admin/pedidos", "📦 订单/发货", "📦 Pedidos/envio"], ["/admin/devolucoes", "↩️ 退货售后", "↩️ Devoluções"], ["/admin/frete", "🚚 运费模板", "🚚 Frete"]]],
  ["4 · 代理管理", "4 · Revendedores", [["/admin/agentes", "👥 代理/实名/域名", "👥 Revendedores"], ["/agent", "🔁 代理后台预览", "🔁 Prévia revendedor"]]],
  ["5 · 财务管理", "5 · Financeiro", [["/admin/financeiro", "💰 佣金与提现", "💰 Comissões e saques"], ["/admin/pagamentos", "💳 支付与收款", "💳 Pagamentos"], ["/admin/fiscal", "🧾 税务月报", "🧾 Fiscal"]]],
  ["6 · 仓库管理", "6 · Estoque", [["/admin/estoque", "🏬 仓库/库存", "🏬 Estoque"]]],
  ["7 · 营销管理", "7 · Marketing", [["/admin/cupons", "🎟️ 优惠券", "🎟️ Cupons"], ["/admin/promocoes", "🎁 活动总控", "🎁 Promoções"], ["/admin/marketing", "📣 营销/推广链接", "📣 Marketing/links"], ["/admin/materiais", "🎬 素材库", "🎬 Materiais"], ["/admin/crescimento", "🚀 增长工具", "🚀 Crescimento"]]],
  ["8 · 内容管理", "8 · Conteúdo", [["/admin/homepage", "🏠 首页装修/广告位", "🏠 Página inicial"], ["/admin/parceiros", "🤝 代理介绍页", "🤝 Página parceiros"], ["/admin/real-life", "📸 真人实拍墙", "📸 Fotos reais"]]],
  ["9 · 客户管理", "9 · Clientes", [["/admin/clientes", "🧑‍🤝‍🧑 客户CRM", "🧑‍🤝‍🧑 Clientes"], ["/admin/avaliacoes", "⭐ 评价管理", "⭐ Avaliações"]]],
  ["10 · 系统管理", "10 · Sistema", [["/admin/alertas", "🚨 异常预警", "🚨 Alertas"], ["/admin/notificacoes", "🔔 通知中心", "🔔 Notificações"], ["/admin/sistema", "👥 员工子账号", "👥 Equipe"], ["/admin/logs", "📜 操作日志", "📜 Registros"], ["/admin/risco", "🛡️ 风控处罚", "🛡️ Risco"], ["/admin/conformidade", "⚖️ 合规/数据权利", "⚖️ Conformidade"], ["/admin/dominio", "🌐 域名绑定", "🌐 Domínio"], ["/admin/configuracoes", "⚙️ 系统设置", "⚙️ Configurações"], ["/admin/conta", "🔐 账号安全", "🔐 Segurança"], ["/admin/ajuda", "❓ 帮助中心", "❓ Ajuda"]]],
];
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/conta?next=/admin");
  if (user.role !== "admin") redirect("/");
  // 员工子账号只看到自己权限内的菜单（超级管理员全看）。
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
  const visible = (items: string[][]) => items.filter(([href]) => {
    const perm = PERM_OF[href]; return !perm || hasPermission(user, perm); });
  const zh = getLang() === "zh";
  const groups = GROUPS.map(([tz, tp, items]) => ({ title: zh ? tz : tp, items: visible(items.map(([h, lz, lp]) => [h, zh ? lz : lp])) })).filter(g => g.items.length);
  return <AdminShell title={zh ? "商家后台" : "Painel da loja"} subtitle={user.email} nav={[]} groups={groups}>{children}</AdminShell>;
}

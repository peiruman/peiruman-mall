import { cookies } from "next/headers";
export type Lang = "pt" | "zh";
export function getLang(): Lang { return cookies().get("pm_lang")?.value === "zh" ? "zh" : "pt"; }
const dict: Record<string, { pt: string; zh: string }> = {
  home: { pt: "Início", zh: "首页" }, products: { pt: "Produtos", zh: "全部产品" },
  cart: { pt: "Carrinho", zh: "购物车" }, account: { pt: "Minha conta", zh: "我的账户" },
  agent: { pt: "Seja revendedor", zh: "代理中心" }, search: { pt: "Buscar produtos...", zh: "搜索产品..." },
  buy: { pt: "Comprar agora", zh: "立即购买" }, addCart: { pt: "Adicionar ao carrinho", zh: "加入购物车" },
  pixOff: { pt: "no Pix (-10%)", zh: "Pix价（9折）" }, or: { pt: "ou", zh: "或" },
  freeShip: { pt: "Frete calculado pelo CEP", zh: "运费按 CEP 计算" },
  featured: { pt: "Mais vendidos", zh: "爆款推荐" }, newArrivals: { pt: "Novidades", zh: "新品上市" },
  categories: { pt: "Categorias", zh: "品类" }, checkout: { pt: "Finalizar compra", zh: "结账" },
  login: { pt: "Entrar", zh: "登录" }, register: { pt: "Criar conta", zh: "注册" },
  trackOrder: { pt: "Rastrear pedido", zh: "订单查询" },
  agentTitle: { pt: "Venda sem estoque, lucre com a PEIRUMAN", zh: "零库存卖货，和 PEIRUMAN 一起赚钱" },
  agentSub: { pt: "Escolha produtos, compartilhe seu link e receba comissão via Pix. Nós cuidamos do estoque e da entrega.", zh: "选品上架、分享链接、Pix 收佣金。库存和发货我们全包。" },
  joinAgent: { pt: "Quero ser revendedor", zh: "我要做代理" },
  returns: { pt: "Troca e devolução em até 7 dias", zh: "7天无理由退换" },
  secure: { pt: "Compra protegida", zh: "购物保障" },
  reviews: { pt: "Avaliações", zh: "顾客评价" },
  freightCalc: { pt: "Calcular frete (CEP)", zh: "运费估算（CEP）" },
  calc: { pt: "Calcular", zh: "计算" }, sold: { pt: "vendidos", zh: "已售" },
};
export const t = (lang: Lang, key: string) => dict[key]?.[lang] ?? key;

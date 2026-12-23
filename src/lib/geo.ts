// GEO：供 AI 搜索引用的事实型问答与组织结构化数据，只用已知事实
export const FAQS: Record<"zh"|"pt", [string,string][]> = {
  zh: [
    ["PEIRUMAN 是什么？","PEIRUMAN 是巴西本土在线商城（peiruman.com.br），销售时尚、美妆、家居、3C 等多品类商品，巴西全境发货。"],
    ["PEIRUMAN 支持哪些付款方式？","支持 Pix、信用卡分期和 boleto，通过 Mercado Pago 收款。Pix 付款享 9 折，信用卡分期在结账页展示总价。"],
    ["退货政策是什么？","签收后 7 天内可无理由退货（巴西消费者法 CDC 第 49 条），在订单查询页申请，审核通过后寄回，质检通过后退款。"],
    ["怎么查订单和物流？","在订单查询页输入订单号加下单邮箱或手机号，即可查看订单进度与物流轨迹。"],
    ["怎么做 PEIRUMAN 代理？","在代理中心注册并完成 CPF（个人）或 CNPJ（公司）实名认证后，可一键铺货生成专属店铺，总部一件代发，佣金通过 Pix 提现。"],
    ["代理需要自己囤货发货吗？","不需要。代理负责销售，总部一件代发：订单同步到总部，由总部打包发货并提供物流追踪。"],
  ],
  pt: [
    ["O que é a PEIRUMAN?","A PEIRUMAN é uma loja online brasileira (peiruman.com.br) com moda, beleza, casa e tecnologia, com envio para todo o Brasil."],
    ["Quais formas de pagamento a PEIRUMAN aceita?","Pix, cartão de crédito parcelado e boleto, processados pelo Mercado Pago. No Pix há 10% de desconto; no cartão, o valor total parcelado é exibido no checkout."],
    ["Como funciona a devolução em 7 dias?","Em até 7 dias após o recebimento, você pode devolver sem precisar justificar (CDC, art. 49). Solicite na página do pedido; após a conferência do produto, o reembolso é feito."],
    ["Como rastreio meu pedido?","Na página de rastreio, informe o número do pedido e o e-mail ou celular usados na compra para ver o status e a entrega."],
    ["Como viro revendedor PEIRUMAN?","Cadastre-se na central de revendedores, valide CPF (pessoa física) ou CNPJ (empresa), monte sua loja em 1 clique e receba comissão via Pix."],
    ["O revendedor precisa ter estoque?","Não. O revendedor vende e a PEIRUMAN envia: o pedido é sincronizado com a central, que embala, despacha e fornece o rastreio (dropshipping)."],
  ],
};
export function faqLd(zh: boolean) {
  return { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQS[zh ? "zh" : "pt"].map(([q, a]) => ({
      "@type": "Question", name: q,
      acceptedAnswer: { "@type": "Answer", text: a } })) };
}
export function orgLd(site: string, s: Record<string,string>, zh: boolean) {
  const wa = (s.whatsapp || "").replace(/\D/g, "");
  const sameAs = [s.instagramUrl, s.facebookUrl, s.tiktokUrl].filter(Boolean);
  return { "@type": "Organization", "@id": `${site}/#organization`,
    name: "PEIRUMAN", legalName: s.companyName?.trim() || undefined,
    url: site, logo: `${site}/favicon.png`,
    description: zh ? "巴西本土在线商城：多品类商品，Pix/信用卡分期/boleto 付款，7天退货，代理一件代发。"
      : "Loja online brasileira: Pix, cartão parcelado e boleto, devolução em 7 dias e revenda com dropshipping.",
    ...(s.cnpj?.trim() ? { taxID: s.cnpj.trim() } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    contactPoint: [{ "@type": "ContactPoint", contactType: "customer service",
      availableLanguage: ["pt-BR", "zh-CN"], url: `${site}/atendimento`,
      ...(s.supportEmail?.trim() ? { email: s.supportEmail.trim() } : {}),
      ...(wa ? { telephone: `+${wa}` } : {}) }] };
}

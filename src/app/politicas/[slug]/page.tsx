import { getLang } from "@/lib/i18n";
import DataRequestForm from "./DataRequestForm";
import { getSettings } from "@/lib/db";
import { applyFreeShippingCopy, freeShippingThresholdFromSettings } from "@/lib/freeShipping";
const PAGES: Record<string, { pt: [string, string]; zh: [string, string] }> = {
  trocas: {
    pt: ["Trocas e devoluções", "Conforme o Código de Defesa do Consumidor (art. 49), você pode desistir da compra em até 7 dias corridos após o recebimento, com reembolso total incluindo o frete. Produto com defeito: troca em até 30 dias. Para iniciar, fale com nosso suporte pelo WhatsApp ou e-mail informando o número do pedido."],
    zh: ["退换货政策", "依据巴西消费者法第49条，收货后7天内可无理由退货，全额退款含运费。质量问题30天内换货。办理请通过 WhatsApp 或邮箱联系客服并提供订单号。"],
  },
  privacidade: {
    pt: ["Privacidade (LGPD)", "Coletamos apenas o necessário (LGPD): pedidos (nome, endereço, contato, CPF/CNPJ para NF-e); cadastro de revendedor (CPF/CNPJ, foto do documento e selfie apenas para verificação de identidade e prevenção de fraude, com consentimento específico para dados biométricos). Finalidade e base legal: execução de contrato, obrigação legal/fiscal e consentimento (biometria). Documentos e selfie ficam em área protegida, sem link público, com acesso restrito a revisores autorizados e registro de acesso. Compartilhamento: somente com provedores necessários (pagamento, logística, NF-e e, quando contratado, verificação de identidade como Unico/idwall), nunca venda de dados. Retenção: enquanto durar a relação e pelos prazos legais/fiscais; após isso, exclusão ou anonimização. Você pode solicitar acesso, correção, portabilidade ou exclusão pelo suporte ou pelo formulário abaixo. Cookies: carrinho e idioma."],
    zh: ["隐私政策（LGPD）", "我们仅收集必要数据（LGPD）：订单（姓名、地址、联系方式、开票用 CPF/CNPJ）；代理实名（CPF/CNPJ、证件照与自拍，仅用于身份核验与防冒用，面部生物数据需单独同意）。目的与合法依据：履行合同、法定义务（税务）及同意（生物数据）。证件与自拍存放在受保护后台，不使用公开链接，仅授权审核人员可查看且查看留痕。共享：仅限必要服务商（支付、物流、电子发票，及接入后的人脸认证服务商如 Unico/idwall），绝不出售数据。保存期限：关系存续期间及法定/税务期限，之后删除或匿名化。您可通过客服或下方表单申请查阅、更正、携带或删除数据。Cookie 用于购物车和语言偏好。"],
  },
  termos: {
    pt: ["Termos de serviço", "Ao comprar na PEIRUMAN você concorda com: preços e disponibilidade exibidos no site; pagamento via Pix, cartão ou boleto; prazo de entrega estimado por região; troca e devolução conforme o CDC (7 dias); revendedores devem manter cadastro com CPF/CNPJ válido e não podem anunciar alegações médicas, absolutas ou marcas de terceiros. A PEIRUMAN pode suspender contas que violem estes termos."],
    zh: ["服务条款", "在 PEIRUMAN 购物即同意：以网站展示价格与库存为准；支持 Pix/信用卡/boleto；配送时效按地区估算；退换遵循巴西 CDC 7天规则；代理须以有效 CPF/CNPJ 实名，不得发布医疗宣称、绝对化用语或他人品牌。违规账号可被停用。"],
  },
  entrega: {
    pt: ["Entrega e frete", "Enviamos para todo o Brasil via Correios e transportadoras parceiras. Frete grátis em pedidos acima de R$ 99. Prazo médio de 3 a 10 dias úteis após a confirmação do pagamento, conforme a região. O código de rastreio é enviado após a postagem."],
    zh: ["配送与运费", "通过 Correios 及合作物流发往巴西全境。满 R$99 免邮。付款确认后3-10个工作日送达（视地区）。发货后提供物流单号。"],
  },
};
export default async function Policy({ params }: { params: { slug: string } }) {
  const lang = getLang();
  const page = PAGES[params.slug] || PAGES.trocas;
  const [title, rawBody] = page[lang];
  const threshold = freeShippingThresholdFromSettings(await getSettings().catch(() => ({} as Record<string,string>)));
  const body = applyFreeShippingCopy(rawBody, threshold, lang === "zh");
  return <div className="max-w-3xl mx-auto px-4 py-12"><h1 className="text-3xl font-black">{title}</h1>
    <p className="mt-5 text-gray-600 leading-relaxed">{body}</p>
    {params.slug === "privacidade" && <DataRequestForm lang={lang} />}</div>;
}

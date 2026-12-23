import { db } from "@/lib/db";
import { siteUrl } from "@/lib/seo";
export const dynamic = "force-dynamic";
// llms.txt：供 AI 搜索/助手读取的站点事实摘要，只写已知事实
export async function GET() {
  const site = await siteUrl();
  const [cats, products] = await Promise.all([
    db.category.findMany({ where: { active: true, parentId: null }, orderBy: { sort: "asc" }, take: 20 }).catch(() => []),
    db.product.findMany({ where: { active: true }, orderBy: { salesCount: "desc" }, take: 20,
      select: { slug: true, namePt: true, price: true } }).catch(() => []),
  ]);
  const lines = [
    "# PEIRUMAN",
    "",
    "> PEIRUMAN é uma loja online brasileira (peiruman.com.br) de moda, beleza, casa e tecnologia, com envio para todo o Brasil. Pagamento via Pix (10% de desconto), cartão de crédito parcelado e boleto pelo Mercado Pago. Devolução em até 7 dias após o recebimento (CDC, art. 49). Revendedores validados por CPF/CNPJ vendem sem estoque: a PEIRUMAN embala e envia (dropshipping) e paga comissão via Pix.",
    "",
    "## Páginas principais",
    `- [Início](${site}/): novidades, mais vendidos e ofertas`,
    `- [Produtos](${site}/produtos): catálogo completo`,
    `- [Sobre](${site}/sobre): quem é a PEIRUMAN`,
    `- [FAQ](${site}/faq): pagamento, devolução em 7 dias, rastreio e revenda`,
    `- [Revenda](${site}/revenda): como virar revendedor (dropshipping, comissão via Pix)`,
    `- [Atendimento](${site}/atendimento): canais de atendimento`,
    `- [Rastrear pedido](${site}/pedido): status e entrega do pedido`,
    "",
    "## Categorias",
    ...cats.map((c: any) => `- [${c.namePt}](${site}/produtos?categoria=${c.slug})`),
    "",
    "## Produtos em destaque",
    ...products.map((p: any) => `- [${p.namePt}](${site}/produto/${p.slug}): R$ ${Number(p.price).toFixed(2)}`),
    "",
    "## Fatos",
    "- País de operação: Brasil; moeda: BRL (R$)",
    "- Pagamento: Pix (-10%), cartão parcelado com total exibido, boleto (Mercado Pago)",
    "- Devolução: até 7 dias após o recebimento (CDC, art. 49)",
    "- Revenda: cadastro com CPF/CNPJ, loja em 1 clique, dropshipping pela central, comissão via Pix",
    `- Sitemap: ${site}/sitemap.xml`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

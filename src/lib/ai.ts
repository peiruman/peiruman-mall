import { freeShippingLabel } from "./freeShipping";
// AI 功能：.env 配置 OPENAI_API_KEY 后走真实 API；未配置时本地规则模板生成（标注来源）
export async function aiGenerate(prompt: string, fallback: string) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { text: fallback, source: "local-template" as const };
  try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }], temperature: 0.7 }),
    });
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content;
    if (text) return { text, source: "ai-api" as const };
  } catch {}
  return { text: fallback, source: "local-template" as const };
}

export function localProductDesc(namePt: string, nameZh: string) {
  return {
    pt: `${namePt} — qualidade PEIRUMAN, conforto para o dia todo. Material macio, elástico e durável, perfeito para o uso diário. Envio rápido para todo o Brasil, troca em até 7 dias. Garanta o seu com 10% OFF no Pix!`,
    zh: `${nameZh}——PEIRUMAN 品质，全天舒适。柔软有弹、耐穿耐用，日常百搭。巴西全境快速发货，7天无理由退换。Pix 付款立享9折！`,
  };
}
export function localPromoCopy(namePt: string) {
  return {
    titles: [`${namePt}: o queridinho do momento!`, `Você precisa conhecer: ${namePt}`, `${namePt} com 10% OFF no Pix!`],
    caption: `${namePt} chegou na PEIRUMAN! Qualidade, conforto e preço justo. Link na bio, corre que acaba!`,
    tags: ["#peiruman", "#achadinhos", "#modafeminina", "#tiktokshopbrasil", "#lookdodia"],
  };
}
export function localFaqReply(question: string, freeShippingThreshold = 99) {
  const q = question.toLowerCase();
  if (q.includes("frete") || q.includes("entrega") || q.includes("运费") || q.includes("发货"))
    return `Enviamos para todo o Brasil! ${freeShippingLabel(freeShippingThreshold, false)}. Prazo médio: 3 a 10 dias úteis conforme a região. / 巴西全境发货，${freeShippingLabel(freeShippingThreshold, true)}，时效3-10个工作日。`;
  if (q.includes("troca") || q.includes("devolu") || q.includes("退"))
    return "Você pode trocar ou devolver em até 7 dias após o recebimento, conforme o Código de Defesa do Consumidor. / 收货后7天内可退换。";
  if (q.includes("pix") || q.includes("pagamento") || q.includes("付款"))
    return "Aceitamos Pix (10% OFF), cartão de crédito em até 12x e boleto. / 支持 Pix（9折）、信用卡分期和 boleto。";
  return "Obrigado pela mensagem! Nossa equipe responde em instantes. Enquanto isso, veja nossos produtos mais vendidos na página inicial. / 感谢留言，客服马上回复您。";
}

// 葡语规格文案修正：Shopee 导入时 PDF 断行造成的粘连词（如 depretos/paresaleatórios），
// 前台展示与导入脚本共用同一口径，避免已入库的旧数据继续显示错别字。
const REPLACEMENTS: [RegExp, string][] = [
  [/\bdepretos\b/gi, "de pretos"], [/\bdebrancos\b/gi, "de brancos"],
  [/\bparesaleat[óo]rios\b/gi, "pares aleatórios"], [/\bparespreto\b/gi, "pares preto"],
  [/\bdeleopardo\b/gi, "de leopardo"], [/\bdezebra\b/gi, "de zebra"],
  [/\blistrascinzas\b/gi, "listras cinzas"], [/\bgrandesvermelhos\b/gi, "grandes vermelhos"],
  [/\bcinzaescuro\b/gi, "cinza escuro"], [/\bcastanhoclaro\b/gi, "castanho claro"],
  [/\bbrancoleitoso\b/gi, "branco leitoso"], [/\bduplaaleat[óo]ria\b/gi, "dupla aleatória"],
  [/\bnacor\b/gi, "na cor"], [/\baleatoria\b/gi, "aleatória"], [/\bVarias\b/g, "Várias"],
  [/\b(\d+)\s+pares\s+(aleat[óo]rios?|pretos?|brancos?)\b/gi, "$1 pares $2"],
  [/\bcurtocom\b/gi, "curto com"], [/\balgod[ãa]opara\b/gi, "algodão para"],
  [/\bla[çc]obordado\b/gi, "laço bordado"], [/\btonsneutros\b/gi, "tons neutros"],
  [/\bdoisestilos\b/gi, "dois estilos"],
];
export function fixPtSpecText(value: unknown): string {
  let out = String(value ?? "");
  for (const [re, rep] of REPLACEMENTS) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, " ").trim();
}

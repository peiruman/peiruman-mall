// 违规词检测：商品/店铺/推广文案发布前中葡词库检测，命中拦截或警告并提示改法
import { db } from "./db";
export const DEFAULT_BANNED: [string, string, string, string][] = [
  // word, category, level, suggestion
  ["cura", "medico", "block", "医疗功效宣称违规，改：ajuda no conforto / 有助于舒适"],
  ["trata", "medico", "block", "医疗功效宣称违规，改：cuida / 护理"],
  ["tratamento", "medico", "block", "改：cuidado diário / 日常护理"],
  ["emagrece", "medico", "block", "减肥功效宣称违规，删除功效表述"],
  ["anti-inflamatório", "medico", "block", "药品功效宣称违规，删除"],
  ["melhor do brasil", "absoluto", "block", "绝对化用语，改：um dos favoritos / 深受喜爱"],
  ["100% garantido", "absoluto", "block", "绝对化承诺，改：satisfação garantida em 7 dias（7天退换）"],
  ["número 1", "absoluto", "warn", "排名宣称需有依据，建议删除"],
  ["o mais barato", "absoluto", "warn", "最低价宣称需核实，建议改：preço especial"],
  ["réplica", "marca", "block", "仿冒表述违规，删除品牌仿冒词"],
  ["primeira linha", "marca", "block", "仿冒表述违规，删除"],
  ["nike", "marca", "block", "他人品牌名，删除或改为自有品牌 PEIRUMAN"],
  ["adidas", "marca", "block", "他人品牌名，删除"],
  ["治愈", "medico", "block", "医疗功效宣称违规，改：有助于舒缓"],
  ["治疗", "medico", "block", "医疗宣称违规，改：调理/护理"],
  ["减肥", "medico", "warn", "功效宣称需谨慎，建议删除"],
  ["全网最低", "absoluto", "block", "绝对化用语，改：限时特惠"],
  ["第一品牌", "absoluto", "block", "绝对化用语，删除排名表述"],
  ["100%有效", "absoluto", "block", "绝对化承诺，删除"],
  ["假一赔十", "absoluto", "warn", "承诺需可兑现，建议改：正品保障"],
  ["高仿", "marca", "block", "仿冒表述违规，删除"],
  ["毒品", "proibido", "block", "违禁品词，禁止发布"],
];
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export interface ComplianceHit { word: string; category: string; level: string; suggestion: string }
export async function checkCompliance(texts: (string | null | undefined)[]): Promise<ComplianceHit[]> {
  const text = norm(texts.filter(Boolean).join(" \n "));
  if (!text.trim()) return [];
  let words = await db.bannedWord.findMany({ where: { active: true } }).catch(() => [] as any[]);
  if (!words.length) words = DEFAULT_BANNED.map(([word, category, level, suggestion]) => ({ word, category, level, suggestion }));
  return words.filter((w: any) => text.includes(norm(w.word)))
    .map((w: any) => ({ word: w.word, category: w.category, level: w.level, suggestion: w.suggestion }));
}
// 检测并记录；有 block 命中返回错误信息（调用方拦截），warn 仅记录
export async function guardCompliance(opts: { texts: (string | null | undefined)[]; scene: string;
  actorRole: string; actorName: string; agentSlug?: string | null }) {
  const hits = await checkCompliance(opts.texts);
  if (!hits.length) return { ok: true, hits };
  const blocked = hits.some(h => h.level === "block");
  await db.complianceLog.create({ data: { actorRole: opts.actorRole, actorName: opts.actorName, scene: opts.scene,
    wordsJson: JSON.stringify(hits), excerpt: opts.texts.filter(Boolean).join(" ").slice(0, 200),
    action: blocked ? "blocked" : "warned" } }).catch(() => {});
  if (blocked && opts.agentSlug) {
    const agent = await db.agentProfile.findUnique({ where: { slug: opts.agentSlug } }).catch(() => null);
    if (agent) await db.notification.create({ data: { agentId: agent.id, audience: "agent",
      titlePt: "Conteúdo bloqueado por conformidade", titleZh: "发布被违规词拦截",
      bodyPt: hits.map(h => `${h.word}: ${h.suggestion}`).join("; "),
      bodyZh: hits.map(h => `${h.word}：${h.suggestion}`).join("；") } }).catch(() => {});
  }
  return { ok: !blocked, hits,
    error: blocked ? `Conteúdo bloqueado / 违规词拦截：${hits.filter(h => h.level === "block").map(h => `「${h.word}」${h.suggestion}`).join("；")}` : undefined };
}

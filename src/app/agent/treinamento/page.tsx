import { db } from "@/lib/db";
import { getLang } from "@/lib/i18n";
export const dynamic = "force-dynamic";
export default async function Training() {
  const zh = getLang() === "zh";
  const articles = await db.trainingArticle.findMany({ orderBy: { sort: "asc" } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black">{zh ? "培训中心" : "Treinamento"}</h1>
      {articles.map(a => (
        <details key={a.id} className="border rounded-2xl bg-white">
          <summary className="px-4 py-3 cursor-pointer font-bold">{zh ? a.titleZh : a.titlePt}</summary>
          <p className="px-4 pb-4 text-sm text-gray-600 whitespace-pre-line">{zh ? a.bodyZh : a.bodyPt}</p>
        </details>))}
      {articles.length === 0 && <p className="text-gray-400 text-sm">{zh ? "暂无培训内容" : "Sem conteúdo ainda."}</p>}
    </div>
  );
}

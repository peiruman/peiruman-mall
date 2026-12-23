// 人脸认证防冒用证件：活体+人脸比对状态机
// 服务商 Idwall/Unico/Serpro Datavalid 密钥 .env 或后台配置；未配置走人工审核，禁止自动通过
import { getSettings } from "./db";
import { isSafeExternalUrl } from "./safeUrl";
export interface FaceConfig { provider: string; apiKey: string; endpoint: string; configured: boolean; threshold: number }
export async function faceConfig(): Promise<FaceConfig> {
  const s = await getSettings().catch(() => ({} as Record<string, string>));
  const provider = (s.faceProvider || process.env.FACE_PROVIDER || "").toLowerCase();
  const apiKey = s.faceApiKey || process.env.FACE_API_KEY || process.env.IDWALL_API_KEY || process.env.UNICO_API_KEY || process.env.SERPRO_API_KEY || "";
  const endpoint = s.faceEndpoint || process.env.FACE_ENDPOINT || "";
  const threshold = parseFloat(s.faceThreshold || process.env.FACE_THRESHOLD || "80");
  return { provider, apiKey, endpoint, configured: !!(provider && apiKey && endpoint && isSafeExternalUrl(endpoint)), threshold: isNaN(threshold) ? 80 : threshold };
}
// 调用服务商比对（通用 POST 接口，正式对接按服务商文档调整字段）；失败/未配置绝不自动通过
export async function verifyFaceWithProvider(selfieData: string, documentData: string | null, document: string | null) {
  const cfg = await faceConfig();
  if (!cfg.configured) return { mode: "manual" as const, provider: "manual" };
  try {
    const res = await fetch(cfg.endpoint, { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ provider: cfg.provider, selfie: selfieData, documentImage: documentData, document }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { mode: "manual" as const, provider: cfg.provider, error: `provider ${res.status}` };
    const score = typeof d.score === "number" ? d.score : typeof d.similarity === "number" ? d.similarity * (d.similarity <= 1 ? 100 : 1) : null;
    const liveness = d.liveness === true || d.livenessResult === "passed" ? "passed" : d.liveness === false ? "failed" : "manual";
    return { mode: "provider" as const, provider: cfg.provider, score, liveness,
      passed: score !== null && score >= cfg.threshold && liveness === "passed" };
  } catch (e: any) { return { mode: "manual" as const, provider: cfg.provider, error: e.message }; }
}

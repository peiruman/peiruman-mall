import { PrismaClient } from "@prisma/client";
import { cache } from "react";
import { decryptSettingValue, encryptSettingValue, isSecretSettingKey } from "./fieldCrypto";
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
// SQLite 本地并发：单连接串行写，避免 database is locked（条件更新仍保证防超卖；PostgreSQL 不受影响）
const rawUrl = process.env.DATABASE_URL || "";
const dbUrl = rawUrl.startsWith("file:") && !rawUrl.includes("connection_limit")
  ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}connection_limit=1` : rawUrl;
export const db = globalForPrisma.prisma ?? new PrismaClient(dbUrl ? { datasources: { db: { url: dbUrl } } } : undefined);
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
// React cache：同一请求内 layout/page/seo 多次调用只查一次库，缩短首页 TTFB（Meta 校验抓取有超时）
// 密钥类设置值在库里是 AES-GCM 密文（见 fieldCrypto），这里透明解密；明文旧值兼容原样返回。
export const getSettings = cache(async (): Promise<Record<string, string>> => {
  const rows = await db.siteSetting.findMany();
  const map: Record<string, string> = {};
  rows.forEach(r => { map[r.key] = decryptSettingValue(r.key, r.value); });
  return map;
});

// 保存单个设置：密钥类键自动加密落库（所有写设置的地方统一走这里，勿再直写 siteSetting）。
export async function saveSetting(key: string, value: string) {
  const stored = encryptSettingValue(key, String(value ?? ""));
  return db.siteSetting.upsert({ where: { key }, update: { value: stored }, create: { key, value: stored } });
}

// 密钥类设置永不下发浏览器（子账号看源码也拿不到）；表单以空值表示"不修改"
export const SECRET_SETTING_KEYS = /token|secret|password|apikey|api_key|accesskey|^totp:/i;
export function stripSecretSettings(s: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(s)) out[k] = SECRET_SETTING_KEYS.test(k) ? (v ? "__SET__" : "") : v;
  return out;
}
export { isSecretSettingKey };

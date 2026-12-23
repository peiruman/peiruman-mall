import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission, logOp } from "@/lib/pricing";
import { decryptField } from "@/lib/fieldCrypto";

// 证件图片仅商家后台可查看，不走公开静态目录
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !hasPermission(user, "agents"))
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  const params = new URL(req.url).searchParams;
  const id = params.get("id") || ""; const type = params.get("type") || "document";
  const doc = await db.identityDocument.findUnique({ where: { agentId: id } });
  if (!doc) return NextResponse.json({ error: "Documento não encontrado" }, { status: 404 });
  const map: Record<string, [string, any, any]> = { document: ["imageData", doc.imageData, doc.mimeType], front: ["imageData", doc.imageData, doc.mimeType], back: ["backData", doc.backData, doc.backMime], cartao: ["cartaoCnpjData", doc.cartaoCnpjData, doc.cartaoCnpjMime], contrato: ["contratoSocialData", doc.contratoSocialData, doc.contratoSocialMime], selfie: ["selfieData", doc.selfieData, doc.selfieMime] };
  const [field, stored, mime] = map[type] || map.document;
  if (!stored) return NextResponse.json({ error: "Imagem não encontrada / 未上传该证件" }, { status: 404 });
  // 证件图加密落库，查看时透明解密（明文旧值兼容）；解密失败明确报错，不回密文
  const data = decryptField(stored, `identity:${doc.agentId}:${field}`);
  if (!data) return NextResponse.json({ error: "Documento ilegível / 证件解密失败（加密密钥可能已更换），请联系技术处理" }, { status: 500 });
  await logOp(user, "admin.identity.view", `agent=${id} type=${type}`).catch(() => {}); // 证件查看留痕（LGPD）
  const base64 = data.split(",")[1] || "";
  // MIME 白名单（库里存的 mime 不可信，防 text/html 等被当页面执行）；
  // PDF 强制下载，全部加 CSP sandbox + nosniff，防证件文件内嵌脚本在本站域执行。
  const safeMime = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime) ? mime : "application/octet-stream";
  const isPdf = safeMime === "application/pdf";
  return new NextResponse(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": safeMime,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${isPdf || safeMime === "application/octet-stream" ? "attachment" : "inline"}; filename="documento.${isPdf ? "pdf" : safeMime.split("/")[1] || "bin"}"`,
    },
  });
}

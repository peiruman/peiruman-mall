import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { getCurrentUser } from "@/lib/auth";
import { canAgentOperate, identityLockMessage } from "@/lib/identity";
// 图片/视频上传：商家与代理可用。图片≤8MB，视频 MP4/WebM≤30MB，存 public/uploads
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "agent"].includes(user.role))
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Troque sua senha para continuar / 请先修改密码", code: "MUST_CHANGE_PASSWORD" }, { status: 403 });
  // 代理须实名+人脸通过（canAgentOperate）才能上传，防未审核代理滥用公开存储
  if (user.role === "agent" && !canAgentOperate(user.agentProfile))
    return NextResponse.json({ error: identityLockMessage, code: "AGENT_NOT_APPROVED" }, { status: 403 });
  const b = await req.json();
  const m = String(b.dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp|gif)|video\/(?:mp4|webm));base64,(.+)$/);
  if (!m) return NextResponse.json({ error: "Formato inválido: imagem JPG/PNG/WebP ou vídeo MP4/WebM / 格式不支持" }, { status: 400 });
  const buf = Buffer.from(m[2], "base64");
  const isVideo = m[1].startsWith("video/");
  const limit = isVideo ? 30 * 1024 * 1024 : 8 * 1024 * 1024;
  if (buf.length > limit) return NextResponse.json({ error: isVideo ? "Vídeo máx. 30MB" : "Imagem máx. 8MB" }, { status: 400 });
  // 魔数校验：不信任声明 MIME，防改名文件冒充
  const magicOk = m[1] === "image/jpeg" ? (buf[0]===0xff && buf[1]===0xd8)
    : m[1] === "image/png" ? buf.subarray(0,4).equals(Buffer.from([0x89,0x50,0x4e,0x47]))
    : m[1] === "image/webp" ? (buf.subarray(0,4).toString()==="RIFF" && buf.subarray(8,12).toString()==="WEBP")
    : m[1] === "image/gif" ? buf.subarray(0,3).toString()==="GIF"
    : m[1] === "video/webm" ? buf.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]))
    : buf.subarray(4,8).toString()==="ftyp";
  if (!magicOk || buf.length === 0) return NextResponse.json({ error: "Arquivo inválido / 文件内容与格式不符" }, { status: 400 });
  const dir = path.join(process.cwd(), "public", "uploads");
  await fs.mkdir(dir, { recursive: true });
  const { getSettings } = await import("@/lib/db");
  const settings = await getSettings().catch(() => ({} as Record<string,string>));
  const cdn = (settings.cdnBaseUrl || process.env.CDN_BASE_URL || "").replace(/\/$/, "");
  const base = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  if (!isVideo) {
    // 所有图片（含 GIF）都经 sharp 转 WebP 后才落盘：去 EXIF、剥离尾随载荷；
    // GIF 用 animated 保留动画。sharp 处理失败直接拒绝，绝不存原图。
    try {
      const sharp = (await import("sharp")).default;
      const variants: Record<string,string> = {};
      for (const w of [1200, 800, 400]) {
        const out = await sharp(buf, { animated: m[1] === "image/gif" }).rotate()
          .resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
        const fn = `${base}-${w}.webp`; await fs.writeFile(path.join(dir, fn), out);
        variants[String(w)] = `${cdn}/uploads/${fn}`;
      }
      return NextResponse.json({ ok: true, url: variants["1200"], variants, type: "image",
        size: buf.length, compressed: true, cdn: !!cdn });
    } catch {
      return NextResponse.json({ error: "Imagem inválida ou corrompida / 图片无法解析或已损坏，请换一张 JPG/PNG/WebP" }, { status: 400 });
    }
  }
  const ext = m[1].split("/")[1].replace("jpeg", "jpg");
  const name = `${base}.${ext}`;
  await fs.writeFile(path.join(dir, name), buf);
  return NextResponse.json({ ok: true, url: `${cdn}/uploads/${name}`, type: isVideo ? "video" : "image",
    size: buf.length, compressed: false, cdn: !!cdn,
    ...(isVideo ? { note: "Vídeo salvo original; transcodificação/CDN via configuração / 视频存原文件，转码走CDN服务" } : {}) });
}

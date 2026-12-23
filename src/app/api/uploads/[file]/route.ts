import { promises as fs } from "fs";
import path from "path";

// 上传文件服务路由：next start 生产模式只服务构建时已存在的 public 文件，
// 运行时上传到 public/uploads 的新图会 404（后台预览破图、首页不显示）。
// 本路由直读磁盘 public/uploads，兼容所有已上传的 /uploads/<file> 路径，无需重新上传。
const TYPES: Record<string, string> = {
  ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".png": "image/png", ".gif": "image/gif",
  ".mp4": "video/mp4", ".webm": "video/webm", ".pdf": "application/pdf",
};
export async function GET(_req: Request, { params }: { params: { file: string } }) {
  const name = path.basename(decodeURIComponent(params.file || ""));
  const ext = path.extname(name).toLowerCase();
  // 只允许上传接口生成的文件名形态与白名单扩展名，防路径穿越/脚本直达
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || !TYPES[ext])
    return new Response("Not found", { status: 404 });
  const dir = path.join(process.cwd(), "public", "uploads");
  const fp = path.join(dir, name);
  if (!fp.startsWith(dir + path.sep)) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(fp);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": TYPES[ext],
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

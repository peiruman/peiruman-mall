import { NextResponse } from "next/server";
import { clearAuthCookie } from "@/lib/auth";
// 普通退出登录：清本机 pm_auth cookie（属性与登录时一致，确保浏览器真正删除）。
export async function POST() { clearAuthCookie(); return NextResponse.json({ ok: true }); }

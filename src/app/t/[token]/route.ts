import type { NextRequest } from "next/server";
import { enterWithToken } from "@/server/links";

/**
 * 個人専用 URL（マジックリンク）の入口: /t/{token}
 * トークンを検証し、その実施回に限定した受検者セッションを発行して画面へ移動する。
 * URL バーにトークンを残さないよう、すぐにトークンなしの URL へリダイレクトする。
 * 相対パスでリダイレクトする（リバースプロキシ配下でもホスト名が変わらず、Cookie が維持される）。
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/t/[token]">) {
  const { token } = await ctx.params;
  const path = await enterWithToken(token);
  return new Response(null, { status: 303, headers: { Location: path, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
}

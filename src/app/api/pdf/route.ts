import type { NextRequest } from "next/server";
import { isServerPdfEnabled, renderPdf } from "@/server/pdf";
import { readSession } from "@/lib/session";

/**
 * GET /api/pdf?path=/employee/result/xxx — 画面と同じ内容の PDF をダウンロードする。
 * 出力できるのは下記のページのみ。ページ側の権限判定（本人・実施者・同意）がそのまま適用される。
 */
const ALLOWED = [
  /^\/employee\/result\/[\w-]+$/,
  /^\/implementer\/responses\/[\w-]+$/,
  /^\/staff\/responses\/[\w-]+$/,
  /^\/(implementer|staff)\/companies\/[\w-]+\/analysis$/,
];

export async function GET(req: NextRequest) {
  if (!isServerPdfEnabled()) return new Response("Not Found", { status: 404 });
  if (!(await readSession())) return new Response("Unauthorized", { status: 401 });
  const path = req.nextUrl.searchParams.get("path") ?? "";
  const query = req.nextUrl.searchParams.get("q") ?? "";
  if (!ALLOWED.some((re) => re.test(path)) || !/^[\w=&%.-]*$/.test(query)) return new Response("Bad Request", { status: 400 });
  const origin = process.env.PDF_INTERNAL_BASE_URL ?? req.nextUrl.origin;
  try {
    const pdf = await renderPdf(`${origin}${path}${query ? `?${query}` : ""}`, req.headers.get("cookie") ?? "");
    const name = path.startsWith("/employee") ? "stresscheck-result.pdf" : path.endsWith("/analysis") ? "group-analysis.pdf" : "individual-result.pdf";
    return new Response(Buffer.from(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.startsWith("PDF_SOURCE_")) return new Response("Not Found", { status: 404 });
    console.error("[pdf] failed", e);
    return new Response("PDF の生成に失敗しました。画面の印刷機能をご利用ください。", { status: 500 });
  }
}

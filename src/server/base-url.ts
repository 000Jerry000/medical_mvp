import "server-only";
import { headers } from "next/headers";

/**
 * メール内の URL に使うベース URL。
 * 本番は APP_BASE_URL（例: https://stresscheck.example.co.jp）を必ず設定する。
 * 未設定の場合はリクエストの Host から組み立てる（定期ジョブなどリクエスト外では localhost）。
 */
export async function getBaseUrl(): Promise<string> {
  const env = process.env.APP_BASE_URL?.replace(/\/+$/, "");
  if (env) return env;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
  } catch {
    // リクエスト外
  }
  return "http://localhost:3000";
}

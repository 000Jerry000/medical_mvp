import "server-only";
/**
 * 外部連携 REST API（/api/v1）の共通処理: API キー認証・エラー形式・冪等キー。
 *
 * 認証: Authorization: Bearer sck_xxxxxxxx…（管理画面「外部連携」で発行。DB にはハッシュのみ保存）
 * エラー: { "error": { "code": "...", "message": "..." } }
 * 冪等: POST に Idempotency-Key ヘッダーを付けると、同じキーの再送では前回の結果を返す。
 */
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { prisma } from "@/lib/db";
import { hashToken, randomToken } from "@/lib/tokens";
import { ServiceError } from "./errors";
import { processOnce } from "./events";
import { audit } from "./audit";

export const API_KEY_PREFIX = "sck_";

export async function issueApiKey(name: string, actorId: string) {
  const plain = `${API_KEY_PREFIX}${randomToken(32)}`;
  const key = await prisma.apiKey.create({ data: { name, prefix: plain.slice(0, 12), keyHash: hashToken(plain), createdById: actorId } });
  await audit(actorId, "API_KEY_ISSUED", { targetType: "ApiKey", targetId: key.id, detail: name });
  return { id: key.id, plain };
}

async function authenticate(req: Request) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!m || !m[1].startsWith(API_KEY_PREFIX)) return null;
  const key = await prisma.apiKey.findUnique({ where: { keyHash: hashToken(m[1]) } });
  if (!key || key.revokedAt) return null;
  await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return key;
}

export function apiError(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error: { code, message, ...extra } }, { status, headers: { "Cache-Control": "no-store" } });
}

type Ctx = { key: { id: string; name: string }; req: Request };

export function apiRoute<P>(handler: (ctx: Ctx, params: P) => Promise<Response>) {
  return async (req: Request, context: { params: Promise<P> }) => {
    const key = await authenticate(req);
    if (!key) return apiError(401, "UNAUTHORIZED", "API キーが無効です");
    try {
      return await handler({ key, req }, await context.params);
    } catch (e) {
      if (e instanceof ServiceError) return apiError(e.status, e.code, e.message);
      if (e instanceof ZodError) return apiError(422, "VALIDATION_ERROR", "入力内容が正しくありません", { issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
      if (e instanceof SyntaxError) return apiError(400, "INVALID_JSON", "JSON の形式が正しくありません");
      const requestId = randomUUID();
      console.error(`[api] ${requestId}`, e);
      return apiError(500, "INTERNAL_ERROR", "サーバーエラーが発生しました", { requestId });
    }
  };
}

/** Idempotency-Key があれば 1 回だけ実行し、再送には同じ応答を返す */
export async function idempotent(ctx: Ctx, type: string, fn: () => Promise<{ status: number; body: unknown }>): Promise<Response> {
  const k = ctx.req.headers.get("idempotency-key");
  if (!k) {
    const out = await fn();
    return Response.json(out.body, { status: out.status });
  }
  if (k.length > 200) return apiError(400, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key が長すぎます");
  const res = await processOnce(`api:${ctx.key.id}`, k, type, async () => ({ status: "PROCESSED", result: await fn() }));
  if (!res.result) return apiError(409, "IN_PROGRESS", "同じ Idempotency-Key のリクエストを処理中です");
  return Response.json(res.result.body, { status: res.result.status, headers: res.duplicate ? { "Idempotent-Replayed": "true" } : {} });
}

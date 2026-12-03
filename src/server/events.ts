import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export type Processed<T> = { duplicate: boolean; status: string; result: T | null };

/**
 * 外部イベントを「1 回だけ」処理する（冪等性）。
 * - 同じ (source, eventId) が処理済みなら、前回の結果を返して何もしない（Webhook の再送・API の再試行に対応）
 * - 失敗した場合は FAILED として記録し例外を再送出する → 送信元の再試行で再処理される
 */
export async function processOnce<T>(source: string, eventId: string, type: string, fn: () => Promise<{ status: "PROCESSED" | "IGNORED"; result: T }>): Promise<Processed<T>> {
  let record = await prisma.externalEvent.findUnique({ where: { source_eventId: { source, eventId } } });
  if (record && (record.status === "PROCESSED" || record.status === "IGNORED")) {
    return { duplicate: true, status: record.status, result: record.result ? (JSON.parse(record.result) as T) : null };
  }
  if (!record) {
    try {
      record = await prisma.externalEvent.create({ data: { source, eventId, type } });
    } catch (e) {
      // 同時に届いた同一イベント
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { duplicate: true, status: "RECEIVED", result: null };
      }
      throw e;
    }
  }
  try {
    const out = await fn();
    await prisma.externalEvent.update({
      where: { id: record.id },
      data: { status: out.status, result: JSON.stringify(out.result ?? null), error: null, processedAt: new Date() },
    });
    return { duplicate: false, status: out.status, result: out.result };
  } catch (e) {
    await prisma.externalEvent.update({ where: { id: record.id }, data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 1000) : String(e) } });
    throw e;
  }
}

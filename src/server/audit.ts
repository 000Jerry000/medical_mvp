import "server-only";
import { prisma } from "@/lib/db";

/** 監査ログ。userId = null は本人以外の自動処理（Webhook・API・本人による再送信フォーム等） */
export async function audit(
  userId: string | null,
  action: string,
  opts: { companyId?: string; targetType?: string; targetId?: string; detail?: string } = {},
) {
  await prisma.auditLog.create({ data: { userId, action, ...opts } });
}

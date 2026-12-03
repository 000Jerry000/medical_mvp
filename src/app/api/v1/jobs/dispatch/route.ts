import { apiRoute } from "@/server/api";
import { dispatchDueInvitations } from "@/server/companies";

/**
 * POST /api/v1/jobs/dispatch — 定期ジョブ（EventBridge Scheduler・cron 等から 15 分おきに呼ぶ）。
 * 開始日を迎えた実施回の受検案内メールを送信する。何度呼んでも二重送信しない。
 */
export const POST = apiRoute(async () => {
  const invitations = await dispatchDueInvitations();
  return Response.json({ invitations });
});

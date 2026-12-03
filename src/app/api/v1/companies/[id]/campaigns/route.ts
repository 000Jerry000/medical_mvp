import { z } from "zod";
import { isAnswerable } from "@/lib/campaign";
import { apiRoute, idempotent } from "@/server/api";
import { campaignSchema, createCampaign } from "@/server/companies";
import { sendExamMails } from "@/server/links";
import { campaignDto } from "@/server/dto";

const bodySchema = campaignSchema.extend({ sendInvitationsNow: z.boolean().default(false) });

/**
 * POST /api/v1/companies/{id}/campaigns — 実施回の作成。
 * sendInvitationsNow=true かつ実施期間中なら、全受検者に案内メールを即時送信する。
 * それ以外は autoInvite=true のとき、開始日に定期ジョブが送信する。
 */
export const POST = apiRoute<{ id: string }>(async (ctx, { id }) => {
  const { sendInvitationsNow, ...input } = bodySchema.parse(await ctx.req.json());
  return idempotent(ctx, "campaign.create", async () => {
    const campaign = await createCampaign(id, input, { actorId: null, via: "API" });
    const mail = sendInvitationsNow && isAnswerable(campaign) ? await sendExamMails({ campaignId: campaign.id, kind: "INVITATION", trigger: "API" }) : null;
    return { status: 201, body: { data: campaignDto(campaign), mail } };
  });
});

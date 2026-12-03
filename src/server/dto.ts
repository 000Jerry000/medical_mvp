import "server-only";
import type { Campaign, Company } from "@prisma/client";

/** API で返す企業情報。ストレスチェックの回答・結果は API では一切返さない（設計方針）。 */
export function companyDto(c: Company, employeeCount?: number) {
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    partnerId: c.partnerId,
    contract: {
      status: c.contractStatus,
      plan: c.contractPlan,
      seatLimit: c.seatLimit,
      seatsUsed: employeeCount ?? null,
      startsAt: c.contractStartsAt,
      endsAt: c.contractEndsAt,
      billingMethod: c.billingMethod,
      billingCustomerId: c.billingCustomerId,
      billingSubscriptionId: c.billingSubscriptionId,
    },
    provisionedBy: c.provisionedBy,
    createdAt: c.createdAt,
  };
}

export function campaignDto(c: Campaign) {
  return {
    id: c.id,
    companyId: c.companyId,
    name: c.name,
    questionnaire: c.questionnaire,
    highStressMethod: c.highStressMethod,
    status: c.status,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    resultGraceDays: c.resultGraceDays,
    autoInvite: c.autoInvite,
    invitationSentAt: c.invitationSentAt,
  };
}

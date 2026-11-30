import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "./db";
import { decryptJson } from "./crypto";
import { audit, type CurrentUser } from "./auth";
import { canViewIndividualResult, hasCompanyAccess } from "./policy";
import type { Answers } from "./stresscheck/questionnaires";
import type { IndividualResult, Sex } from "./stresscheck/scoring";
import type { Member } from "./stresscheck/analysis";

/** 担当企業の最新（または指定）の実施回 */
export async function getCampaign(companyId: string, campaignId?: string | null) {
  return campaignId
    ? prisma.campaign.findFirst({ where: { id: campaignId, companyId } })
    : prisma.campaign.findFirst({ where: { companyId }, orderBy: { startsAt: "desc" } });
}

export async function getAccessibleCompany(user: CurrentUser, companyId: string) {
  if (!hasCompanyAccess(user, companyId)) notFound();
  const company = await prisma.company.findUnique({ where: { id: companyId }, include: { partner: true } });
  if (!company) notFound();
  return company;
}

/** 集団分析用: 受検済みの回答を復号して返す（呼び出し側で権限確認済みであること） */
export async function loadMembers(companyId: string, campaignId: string): Promise<Member[]> {
  const rows = await prisma.response.findMany({
    where: { companyId, campaignId, status: "SUBMITTED" },
    include: { employee: { include: { department: true } } },
  });
  return rows.map((r) => ({
    sex: r.employee.sex as Sex,
    department: r.employee.department?.name ?? null,
    answers: decryptJson<Answers>(r.answersEnc) ?? {},
    isHighStress: !!r.isHighStress,
  }));
}

/**
 * 個人結果の取得。policy.canViewIndividualResult を満たさない場合は 404（存在も秘匿）。
 * 本人以外の閲覧は監査ログに記録する。
 */
export async function loadIndividualResult(user: CurrentUser, responseId: string) {
  const r = await prisma.response.findUnique({
    where: { id: responseId },
    include: {
      campaign: true,
      company: true,
      employee: { include: { user: true, department: true } },
      notes: { include: { author: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!r || r.status !== "SUBMITTED") notFound();
  if (!canViewIndividualResult(user, r)) notFound();
  const result = decryptJson<IndividualResult>(r.resultEnc);
  if (!result) notFound();
  if (user.role !== "EMPLOYEE") {
    await audit(user.id, "VIEW_INDIVIDUAL_RESULT", {
      companyId: r.companyId,
      targetType: "Response",
      targetId: r.id,
      detail: `${r.employee.user.name}（${r.employee.employeeNo}）`,
    });
  }
  const notes = r.notes.map((n) => ({ id: n.id, author: n.author.name, createdAt: n.createdAt, body: decryptJson<string>(n.bodyEnc) ?? "" }));
  return { response: r, result, notes };
}

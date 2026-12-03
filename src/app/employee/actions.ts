"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { encryptJson } from "@/lib/crypto";
import { isComplete, sanitizeAnswers } from "@/lib/stresscheck/questionnaires";
import { scoreResponse } from "@/lib/stresscheck/scoring";
import { isAnswerable } from "@/lib/campaign";

/** 本人の、実施中の実施回に属する、未提出の受検データのみ操作可能 */
async function loadOwnOpenResponse(responseId: string) {
  const user = await requireRole("EMPLOYEE");
  const response = await prisma.response.findUnique({
    where: { id: responseId },
    include: { campaign: true, employee: true },
  });
  if (!response || response.employeeId !== user.employeeId || response.campaignId !== user.campaignId) throw new Error("NOT_FOUND");
  return { user, response };
}

export async function saveProgress(responseId: string, rawAnswers: unknown): Promise<{ ok: boolean; savedAt?: string; error?: string }> {
  const { response } = await loadOwnOpenResponse(responseId);
  if (response.status === "SUBMITTED") return { ok: false, error: "提出済みです" };
  if (!isAnswerable(response.campaign)) return { ok: false, error: "実施期間外です" };
  const answers = sanitizeAnswers(response.campaign.questionnaire, rawAnswers);
  await prisma.response.update({
    where: { id: response.id },
    data: {
      answersEnc: encryptJson(answers),
      progress: Object.keys(answers).length,
      status: "IN_PROGRESS",
      startedAt: response.startedAt ?? new Date(),
    },
  });
  return { ok: true, savedAt: new Date().toISOString() };
}

export async function submitResponse(responseId: string, rawAnswers: unknown): Promise<{ ok: false; error: string } | never> {
  const { user, response } = await loadOwnOpenResponse(responseId);
  if (response.status === "SUBMITTED") redirect(`/employee/result/${response.id}`);
  if (!isAnswerable(response.campaign)) return { ok: false, error: "実施期間外のため提出できません" };
  const q = response.campaign.questionnaire;
  const answers = sanitizeAnswers(q, rawAnswers);
  if (!isComplete(q, answers)) return { ok: false, error: "未回答の項目があります" };

  const result = scoreResponse(q, answers, response.employee.sex as "MALE" | "FEMALE", response.campaign.highStressMethod as "SUM" | "CONVERTED");
  await prisma.response.update({
    where: { id: response.id },
    data: {
      answersEnc: encryptJson(answers),
      progress: Object.keys(answers).length,
      status: "SUBMITTED",
      submittedAt: new Date(),
      startedAt: response.startedAt ?? new Date(),
      resultEnc: encryptJson(result),
      isHighStress: result.highStress.isHighStress,
      followUpStatus: result.highStress.isHighStress ? "TO_RECOMMEND" : "NONE",
    },
  });
  await audit(user.id, "RESPONSE_SUBMITTED", { companyId: response.companyId, targetType: "Response", targetId: response.id });
  revalidatePath("/employee");
  redirect(`/employee/result/${response.id}?submitted=1`);
}

/** 事業者への結果提供の同意・撤回 */
export async function setConsent(responseId: string, consent: boolean) {
  const user = await requireRole("EMPLOYEE");
  const r = await prisma.response.findUnique({ where: { id: responseId } });
  if (!r || r.employeeId !== user.employeeId || r.campaignId !== user.campaignId || r.status !== "SUBMITTED") throw new Error("NOT_FOUND");
  await prisma.response.update({
    where: { id: r.id },
    data: { consentToShare: consent, consentAt: consent ? new Date() : null },
  });
  await audit(user.id, consent ? "CONSENT_GRANTED" : "CONSENT_WITHDRAWN", { companyId: r.companyId, targetType: "Response", targetId: r.id });
  revalidatePath(`/employee/result/${r.id}`);
}

/** 面接指導の申出（申出をもって結果の事業者提供に同意したものとみなされる） */
export async function requestInterview(responseId: string) {
  const user = await requireRole("EMPLOYEE");
  const r = await prisma.response.findUnique({ where: { id: responseId } });
  if (!r || r.employeeId !== user.employeeId || r.campaignId !== user.campaignId || r.status !== "SUBMITTED" || !r.isHighStress) throw new Error("NOT_FOUND");
  if (r.interviewRequested) return;
  await prisma.response.update({
    where: { id: r.id },
    data: { interviewRequested: true, interviewRequestedAt: new Date(), followUpStatus: "APPLIED" },
  });
  await audit(user.id, "INTERVIEW_REQUESTED", { companyId: r.companyId, targetType: "Response", targetId: r.id });
  revalidatePath(`/employee/result/${r.id}`);
}

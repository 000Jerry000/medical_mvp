"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { canCorrectEmployeeEmail, canResendExamLink, canSendReminder } from "@/lib/policy";
import { sendExamMails, summaryMessage } from "@/server/links";
import { correctEmployeeEmail } from "@/server/companies";
import { ServiceError } from "@/server/errors";

type State = { ok?: boolean; error?: string; message?: string };

async function loadCampaign(companyId: string, campaignId: string) {
  return prisma.campaign.findFirst({ where: { id: campaignId, companyId } });
}

/** 未受検者（回答中を含む）へ受検リマインドを送信。本文には個人専用 URL のみを含め、結果情報は一切含めない。 */
export async function sendReminders(companyId: string, campaignId: string, _: State, fd: FormData): Promise<State> {
  const user = await requireRole("STAFF", "IMPLEMENTER");
  if (!canSendReminder(user, companyId) || !(await loadCampaign(companyId, campaignId))) return { error: "権限がありません" };
  const note = String(fd.get("message") ?? "").trim().slice(0, 500);
  const s = await sendExamMails({ campaignId, kind: "REMINDER", actorId: user.id, note: note || undefined });
  if (s.error) return { error: s.error };
  if (s.targets === 0) return { error: "送信対象者がいません" };
  await audit(user.id, "REMINDER_SENT", { companyId, targetType: "Campaign", targetId: campaignId, detail: `${s.targets}名` });
  revalidatePath(`/staff/companies/${companyId}`);
  return { ok: true, message: `リマインドを${summaryMessage(s)}` };
}

/** 案内メールをまだ受け取っていない受検者（追加登録者など）へ受検案内を送信 */
export async function sendInvitations(companyId: string, campaignId: string): Promise<State> {
  const user = await requireRole("STAFF", "IMPLEMENTER");
  if (!canSendReminder(user, companyId) || !(await loadCampaign(companyId, campaignId))) return { error: "権限がありません" };
  const s = await sendExamMails({ campaignId, kind: "INVITATION", onlyNotInvited: true, actorId: user.id });
  if (s.error) return { error: s.error };
  if (s.targets === 0) return { error: "未案内の受検者はいません" };
  await audit(user.id, "INVITATION_SENT", { companyId, targetType: "Campaign", targetId: campaignId, detail: `${s.targets}名` });
  revalidatePath(`/staff/companies/${companyId}`);
  return { ok: true, message: `受検案内を${summaryMessage(s)}` };
}

/**
 * 個別再送: 本人の登録アドレスへ個人専用 URL を再送する。
 * URL は画面に表示しない（実施事務従事者が URL を入手できると本人になりすませるため）。
 */
export async function resendLink(companyId: string, campaignId: string, employeeId: string): Promise<State> {
  const user = await requireRole("STAFF", "IMPLEMENTER");
  if (!canResendExamLink(user, companyId) || !(await loadCampaign(companyId, campaignId))) return { error: "権限がありません" };
  const employee = await prisma.employee.findFirst({ where: { id: employeeId, companyId }, include: { user: true } });
  if (!employee) return { error: "受検者が見つかりません" };
  const s = await sendExamMails({ campaignId, kind: "RESEND", employeeIds: [employeeId], actorId: user.id });
  if (s.error) return { error: s.error };
  await audit(user.id, "LINK_RESENT", { companyId, targetType: "Employee", targetId: employeeId, detail: employee.user.name });
  revalidatePath(`/staff/companies/${companyId}`);
  if (s.suppressed) return { error: "このアドレスは過去に不達のため送信を停止しています。アドレスを修正してください。" };
  if (s.bounced) return { error: "送信しましたが、不達となりました。アドレスを確認してください。" };
  return { ok: true, message: "再送しました" };
}

/** 不達アドレスの修正（実施事務従事者は未回答の受検者のみ。policy.canCorrectEmployeeEmail 参照） */
export async function correctEmail(companyId: string, campaignId: string, employeeId: string, _: State, fd: FormData): Promise<State> {
  const user = await requireRole("STAFF", "SYSTEM_ADMIN");
  const employee = await prisma.employee.findFirst({ where: { id: employeeId, companyId } });
  if (!employee) return { error: "受検者が見つかりません" };
  const response = await prisma.response.findUnique({ where: { campaignId_employeeId: { campaignId, employeeId } }, select: { status: true } });
  if (!canCorrectEmployeeEmail(user, companyId, response?.status)) {
    return { error: "回答が始まっている受検者のアドレスは変更できません。システム運営管理者にご依頼ください。" };
  }
  try {
    const out = await correctEmployeeEmail(employeeId, String(fd.get("email") ?? ""), { actorId: user.id, via: "ADMIN" });
    revalidatePath(`/staff/companies/${companyId}`);
    return { ok: true, message: out.mail ? `アドレスを修正し、${summaryMessage(out.mail)}` : "アドレスを修正しました" };
  } catch (e) {
    if (e instanceof ServiceError) return { error: e.message };
    if (e instanceof Error && e.name === "ZodError") return { error: "メールアドレスの形式が正しくありません" };
    throw e;
  }
}

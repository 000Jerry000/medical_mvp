"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { encryptJson } from "@/lib/crypto";
import { canManageFollowUp } from "@/lib/policy";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUS } from "@/lib/constants";
import { sendExamMails } from "@/server/links";

type State = { ok?: boolean; error?: string; message?: string };

async function loadManaged(responseId: string) {
  const user = await requireRole("IMPLEMENTER");
  const r = await prisma.response.findUnique({ where: { id: responseId }, include: { employee: { include: { user: true } }, company: true } });
  if (!r || !canManageFollowUp(user, r.companyId)) throw new Error("NOT_FOUND");
  return { user, r };
}

export async function updateFollowUp(responseId: string, _: State, fd: FormData): Promise<State> {
  const { user, r } = await loadManaged(responseId);
  const parsed = z.enum(FOLLOW_UP_STATUS).safeParse(fd.get("status"));
  if (!parsed.success) return { error: "ステータスが不正です" };
  await prisma.response.update({ where: { id: r.id }, data: { followUpStatus: parsed.data } });
  await audit(user.id, "FOLLOWUP_UPDATED", { companyId: r.companyId, targetType: "Response", targetId: r.id, detail: FOLLOW_UP_LABEL[parsed.data] });
  revalidatePath(`/implementer/responses/${r.id}`);
  return { ok: true, message: `ステータスを「${FOLLOW_UP_LABEL[parsed.data]}」に更新しました` };
}

export async function addNote(responseId: string, _: State, fd: FormData): Promise<State> {
  const { user, r } = await loadManaged(responseId);
  const body = String(fd.get("body") ?? "").trim();
  if (!body) return { error: "メモを入力してください" };
  if (body.length > 2000) return { error: "2,000文字以内で入力してください" };
  await prisma.followUpNote.create({ data: { responseId: r.id, authorId: user.id, bodyEnc: encryptJson(body) } });
  await audit(user.id, "NOTE_ADDED", { companyId: r.companyId, targetType: "Response", targetId: r.id });
  revalidatePath(`/implementer/responses/${r.id}`);
  return { ok: true, message: "対応メモを記録しました" };
}

/** 面接指導の勧奨メールを本人に直接送信（事業者を経由しない） */
export async function sendInterviewGuide(responseId: string) {
  const { user, r } = await loadManaged(responseId);
  // 本人の登録アドレスにのみ、個人専用 URL 付きで送る（事業者を経由しない）
  const sent = await sendExamMails({ campaignId: r.campaignId, kind: "INTERVIEW_GUIDE", employeeIds: [r.employeeId], actorId: user.id });
  if (sent.error || sent.sent === 0) {
    await prisma.followUpNote.create({ data: { responseId: r.id, authorId: user.id, bodyEnc: encryptJson(`勧奨メールを送信できませんでした（${sent.error ?? "不達・送信停止"}）。電話等で連絡してください。`) } });
    revalidatePath(`/implementer/responses/${r.id}`);
    return;
  }
  if (r.followUpStatus === "TO_RECOMMEND") {
    await prisma.response.update({ where: { id: r.id }, data: { followUpStatus: "RECOMMENDED" } });
  }
  await prisma.followUpNote.create({ data: { responseId: r.id, authorId: user.id, bodyEnc: encryptJson("面接指導の勧奨メールを本人に送信。") } });
  await audit(user.id, "FOLLOWUP_UPDATED", { companyId: r.companyId, targetType: "Response", targetId: r.id, detail: "勧奨メール送信" });
  revalidatePath(`/implementer/responses/${r.id}`);
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { encryptJson } from "@/lib/crypto";
import { canManageFollowUp } from "@/lib/policy";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUS } from "@/lib/constants";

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
  await prisma.mailLog.create({
    data: {
      companyId: r.companyId,
      campaignId: r.campaignId,
      toEmail: r.employee.user.email,
      toName: r.employee.user.name,
      kind: "INTERVIEW_GUIDE",
      sentById: user.id,
      subject: "【ストレスチェック】医師による面接指導のご案内",
      body: `${r.employee.user.name} 様\n\nストレスチェックの結果、医師による面接指導の対象となりました。\nご希望の場合は、ストレスチェックの結果画面から「面接指導を申し出る」ボタンを押してください。\n\n※このメールは実施者（${user.name}）から本人にのみ送信しています。会社には送信されていません。`,
    },
  });
  if (r.followUpStatus === "TO_RECOMMEND") {
    await prisma.response.update({ where: { id: r.id }, data: { followUpStatus: "RECOMMENDED" } });
  }
  await prisma.followUpNote.create({ data: { responseId: r.id, authorId: user.id, bodyEnc: encryptJson("面接指導の勧奨メールを本人に送信。") } });
  await audit(user.id, "FOLLOWUP_UPDATED", { companyId: r.companyId, targetType: "Response", targetId: r.id, detail: "勧奨メール送信" });
  revalidatePath(`/implementer/responses/${r.id}`);
}

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { canSendReminder } from "@/lib/policy";
import { fmtDate } from "@/components/ui";

type State = { ok?: boolean; error?: string; message?: string };

/** 未受検者（回答中を含む）へ受検リマインドを送信。結果情報は一切含めない。 */
export async function sendReminders(companyId: string, campaignId: string, _: State, fd: FormData): Promise<State> {
  const user = await requireRole("STAFF", "IMPLEMENTER");
  if (!canSendReminder(user, companyId)) return { error: "権限がありません" };
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, companyId }, include: { company: true } });
  if (!campaign || campaign.status !== "OPEN") return { error: "実施中の実施回がありません" };

  const selected = fd.getAll("employeeId").map(String);
  const employees = await prisma.employee.findMany({
    where: {
      companyId,
      ...(selected.length ? { id: { in: selected } } : {}),
      NOT: { responses: { some: { campaignId, status: "SUBMITTED" } } },
    },
    include: { user: true },
  });
  if (employees.length === 0) return { error: "送信対象者がいません" };

  const note = String(fd.get("message") ?? "").trim().slice(0, 500);
  await prisma.mailLog.createMany({
    data: employees.map((e) => ({
      companyId,
      campaignId,
      toEmail: e.user.email,
      toName: e.user.name,
      kind: "REMINDER",
      sentById: user.id,
      subject: `【${campaign.company.name}】ストレスチェック受検のお願い`,
      body: `${e.user.name} 様\n\n「${campaign.name}」の受検期限は ${fmtDate(campaign.endsAt)} です。\nまだ受検が完了していない方は、下記よりご回答をお願いします（所要時間 約10〜15分）。\n\n${note ? `${note}\n\n` : ""}※ストレスチェックの結果は、ご本人の同意なく会社に提供されることはありません。`,
    })),
  });
  await audit(user.id, "REMINDER_SENT", { companyId, targetType: "Campaign", targetId: campaignId, detail: `${employees.length}名` });
  revalidatePath(`/staff/companies/${companyId}`);
  return { ok: true, message: `${employees.length} 名にリマインドを送信しました` };
}

import "server-only";
import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { hashToken, isWellFormedToken, randomToken } from "@/lib/tokens";
import { isAnswerable, linkDeadline, linkState, type LinkState } from "@/lib/campaign";
import { isServiceEnabled } from "@/lib/contract";
import { fmtDate, fmtDateTime } from "@/components/ui";
import { getBaseUrl } from "./base-url";
import { deliver } from "./mail/send";
import { examMail, type ExamMailKind } from "./mail/templates";
import { audit } from "./audit";
import { createSession } from "@/lib/session";

// ---------------------------------------------------------------------------
// 個人専用 URL（マジックリンク）
// ---------------------------------------------------------------------------

/** 有効な URL があればそれを（同じ URL を再送できるよう）返し、なければ発行する */
export async function getOrIssueLink(employeeId: string, campaignId: string, companyId: string): Promise<{ id: string; token: string }> {
  const existing = await prisma.examLink.findFirst({
    where: { employeeId, campaignId, revokedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return { id: existing.id, token: decrypt(existing.tokenEnc) };
  const token = randomToken();
  const link = await prisma.examLink.create({
    data: { employeeId, campaignId, companyId, tokenHash: hashToken(token), tokenEnc: encrypt(token) },
  });
  return { id: link.id, token };
}

/** URL を再発行する（以前の URL は即時無効）。URL の漏えいが疑われる場合・アドレス変更時に使う */
export async function reissueLink(employeeId: string, campaignId: string, companyId: string) {
  await prisma.examLink.updateMany({ where: { employeeId, campaignId, revokedAt: null }, data: { revokedAt: new Date() } });
  return getOrIssueLink(employeeId, campaignId, companyId);
}

export async function revokeAllLinks(employeeId: string) {
  await prisma.examLink.updateMany({ where: { employeeId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export type ResolvedLink =
  | { state: "VALID"; link: { id: string; employeeId: string; campaignId: string; companyId: string; userId: string } }
  | { state: Exclude<LinkState, "VALID"> | "INVALID" };

/** URL のトークンを検証する。存在しない・形式不正は INVALID（理由を区別しない） */
export async function resolveToken(token: string, now = new Date()): Promise<ResolvedLink> {
  if (!isWellFormedToken(token)) return { state: "INVALID" };
  const link = await prisma.examLink.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { campaign: true, company: true, employee: { select: { userId: true, user: { select: { isActive: true } } } } },
  });
  if (!link || !link.employee.user.isActive) return { state: "INVALID" };
  const state = linkState(link, link.campaign, isServiceEnabled(link.company.contractStatus), now);
  if (state !== "VALID") return { state };
  await prisma.examLink.update({ where: { id: link.id }, data: { lastUsedAt: now, useCount: { increment: 1 } } });
  return { state, link: { id: link.id, employeeId: link.employeeId, campaignId: link.campaignId, companyId: link.companyId, userId: link.employee.userId } };
}

/** トークンを検証し、その実施回に限定した受検者セッションを発行する。戻り値は移動先のパス */
export async function enterWithToken(token: string): Promise<string> {
  const resolved = await resolveToken(token);
  if (resolved.state !== "VALID") return `/link?state=${resolved.state}`;
  await createSession({ userId: resolved.link.userId, role: "EMPLOYEE", lid: resolved.link.id });
  await audit(resolved.link.userId, "LINK_OPENED", { companyId: resolved.link.companyId, targetType: "Campaign", targetId: resolved.link.campaignId });
  return "/employee";
}

// ---------------------------------------------------------------------------
// 受検案内・リマインド・再送信メール
// ---------------------------------------------------------------------------

export type SendSummary = { targets: number; sent: number; bounced: number; suppressed: number; failed: number; error?: string };

export async function sendExamMails(opts: {
  campaignId: string;
  kind: ExamMailKind;
  /** 指定がなければ企業の全受検者（REMINDER は未受検者のみ） */
  employeeIds?: string[];
  /** INVITATION: 一度も案内していない人のみに送る */
  onlyNotInvited?: boolean;
  actorId?: string | null;
  trigger?: "MANUAL" | "SELF_SERVICE" | "AUTO" | "API";
  note?: string;
}): Promise<SendSummary> {
  const empty: SendSummary = { targets: 0, sent: 0, bounced: 0, suppressed: 0, failed: 0 };
  const campaign = await prisma.campaign.findUnique({
    where: { id: opts.campaignId },
    include: { company: { include: { assignments: { where: { role: "IMPLEMENTER" }, include: { user: true } } } } },
  });
  if (!campaign) return { ...empty, error: "実施回が見つかりません" };
  if (!isServiceEnabled(campaign.company.contractStatus)) return { ...empty, error: "契約が停止中のため送信できません" };
  const now = new Date();
  if (opts.kind === "INTERVIEW_GUIDE" || opts.kind === "RESEND") {
    if (linkState({ revokedAt: null }, campaign, true, now) !== "VALID") return { ...empty, error: "個人専用URLの有効期間外です" };
  } else if (!isAnswerable(campaign, now)) {
    return { ...empty, error: "実施期間中ではないため送信できません" };
  }

  const employees = await prisma.employee.findMany({
    where: {
      companyId: campaign.companyId,
      ...(opts.employeeIds ? { id: { in: opts.employeeIds } } : {}),
      ...(opts.kind === "REMINDER" ? { NOT: { responses: { some: { campaignId: campaign.id, status: "SUBMITTED" } } } } : {}),
      ...(opts.onlyNotInvited ? { NOT: { examLinks: { some: { campaignId: campaign.id } } } } : {}),
      user: { isActive: true },
    },
    include: { user: true, responses: { where: { campaignId: campaign.id }, select: { status: true } } },
    orderBy: { employeeNo: "asc" },
  });

  const baseUrl = await getBaseUrl();
  const implementer = campaign.company.assignments.map((a) => `${a.user.name}（${a.user.qualification ?? "実施者"}）`).join("、") || "—";
  const summary: SendSummary = { ...empty, targets: employees.length };

  for (const e of employees) {
    const link = await getOrIssueLink(e.id, campaign.id, campaign.companyId);
    const url = `${baseUrl}/t/${link.token}`;
    const mail = examMail({
      kind: opts.kind,
      employeeName: e.user.name,
      companyName: campaign.company.name,
      campaignName: campaign.name,
      startsAt: fmtDate(campaign.startsAt),
      endsAt: fmtDate(campaign.endsAt),
      deadline: fmtDateTime(linkDeadline(campaign)),
      url,
      resendUrl: `${baseUrl}/resend`,
      implementer,
      submitted: e.responses[0]?.status === "SUBMITTED",
      note: opts.note,
    });
    const res = await deliver({
      to: e.user.email,
      toName: e.user.name,
      subject: mail.subject,
      text: mail.text,
      secrets: [url, link.token],
      kind: opts.kind,
      companyId: campaign.companyId,
      campaignId: campaign.id,
      employeeId: e.id,
      userId: e.userId,
      sentById: opts.actorId ?? null,
      trigger: opts.trigger ?? "MANUAL",
    });
    if (res.status === "SENT") summary.sent++;
    else if (res.status === "BOUNCED") summary.bounced++;
    else if (res.status === "SUPPRESSED") summary.suppressed++;
    else summary.failed++;
  }

  if (opts.kind === "INVITATION" && employees.length > 0 && !campaign.invitationSentAt) {
    await prisma.campaign.update({ where: { id: campaign.id }, data: { invitationSentAt: now } });
  }
  return summary;
}

export function summaryMessage(s: SendSummary, verb = "送信しました"): string {
  const extra = [s.bounced && `不達 ${s.bounced}件`, s.suppressed && `送信停止中 ${s.suppressed}件`, s.failed && `エラー ${s.failed}件`].filter(Boolean);
  return `${s.sent + s.bounced} 名に${verb}${extra.length ? `（${extra.join("・")}）` : ""}`;
}

// ---------------------------------------------------------------------------
// 受検者本人による URL 再送信（ログイン不要の公開フォーム）
// ---------------------------------------------------------------------------

const SELF_RESEND_LIMIT_PER_HOUR = 3;

/**
 * 入力されたアドレスが受検者として登録されていれば、有効期間中の実施回の URL を再送する。
 * 呼び出し側は結果にかかわらず同じ応答を返すこと（登録有無を推測させない）。
 */
export async function selfServiceResend(emailRaw: string): Promise<"SENT" | "NOT_FOUND" | "RATE_LIMITED" | "NO_CAMPAIGN"> {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email }, include: { employee: { include: { company: true } } } });
  const employee = user?.employee;
  if (!user || !user.isActive || user.role !== "EMPLOYEE" || !employee) return "NOT_FOUND";
  if (!isServiceEnabled(employee.company.contractStatus)) return "NO_CAMPAIGN";

  const recent = await prisma.mailLog.count({
    where: { employeeId: employee.id, kind: "RESEND", trigger: "SELF_SERVICE", createdAt: { gte: new Date(Date.now() - 3600_000) } },
  });
  if (recent >= SELF_RESEND_LIMIT_PER_HOUR) return "RATE_LIMITED";

  const now = new Date();
  const campaigns = (await prisma.campaign.findMany({ where: { companyId: employee.companyId, status: { not: "DRAFT" }, startsAt: { lte: now } } })).filter(
    (c) => linkState({ revokedAt: null }, c, true, now) === "VALID",
  );
  if (campaigns.length === 0) return "NO_CAMPAIGN";
  for (const c of campaigns) {
    await sendExamMails({ campaignId: c.id, kind: "RESEND", employeeIds: [employee.id], trigger: "SELF_SERVICE" });
  }
  await audit(null, "LINK_SELF_RESEND", { companyId: employee.companyId, targetType: "Employee", targetId: employee.id });
  return "SENT";
}

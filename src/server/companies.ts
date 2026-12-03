import "server-only";
/**
 * 契約企業・契約・従業員・実施回のサービス層。
 *
 * 管理画面（Server Actions）・REST API（/api/v1）・決済 Webhook のすべてがここを呼ぶ。
 * 画面に依存しない（redirect / revalidatePath を使わない）ため、将来の自動化経路から同じ処理を再利用できる。
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { CONTRACT_STATUSES, PLAN_CODES, type ContractStatus } from "@/lib/constants";
import { defaultSeats, isServiceEnabled, seatsRemaining } from "@/lib/contract";
import { isAnswerable } from "@/lib/campaign";
import { audit } from "./audit";
import { ServiceError } from "./errors";
import { sendPasswordLink } from "./accounts";
import { reissueLink, revokeAllLinks, sendExamMails, type SendSummary } from "./links";

type Actor = { actorId: string | null; via: "ADMIN" | "API" | "WEBHOOK" };

// ---------------------------------------------------------------------------
// 契約企業の発行（管理画面・API・決済 Webhook 共通）
// ---------------------------------------------------------------------------

export const provisionSchema = z.object({
  name: z.string().trim().min(1, "企業名を入力してください").max(100),
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,30}$/, "企業コードは半角英小文字・数字・ハイフン 3〜30 文字")
    .optional(),
  partnerId: z.string().optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  plan: z.enum(PLAN_CODES as [string, ...string[]]).default("STANDARD"),
  seatLimit: z.number().int().min(1).max(100000).optional().nullable(),
  contractStatus: z.enum(CONTRACT_STATUSES).default("ACTIVE"),
  contractStartsAt: z.coerce.date().optional().nullable(),
  contractEndsAt: z.coerce.date().optional().nullable(),
  billing: z
    .object({
      method: z.enum(["INVOICE", "STRIPE"]).default("INVOICE"),
      customerId: z.string().max(200).optional().nullable(),
      subscriptionId: z.string().max(200).optional().nullable(),
    })
    .optional(),
  /** 企業側担当者（実施事務従事者アカウントを発行し、パスワード設定メールを送る） */
  contact: z
    .object({
      name: z.string().trim().min(1).max(50),
      email: z.email(),
    })
    .optional()
    .nullable(),
  /** 担当させる実施者（既存の実施者アカウントのメールアドレス） */
  implementerEmail: z.email().optional().nullable(),
});
export type ProvisionInput = z.input<typeof provisionSchema>;

export async function provisionCompany(raw: ProvisionInput, actor: Actor) {
  const input = provisionSchema.parse(raw);
  if (input.billing?.subscriptionId) {
    const dup = await prisma.company.findUnique({ where: { billingSubscriptionId: input.billing.subscriptionId } });
    if (dup) return { company: dup, created: false, warnings: ["この契約 ID の企業は発行済みです"] };
  }
  const code = input.code ?? `c-${randomBytes(4).toString("hex")}`;
  if (await prisma.company.findUnique({ where: { code } })) throw new ServiceError("CODE_TAKEN", "この企業コードは既に使われています", 409);
  if (input.partnerId && !(await prisma.partner.findUnique({ where: { id: input.partnerId } }))) {
    throw new ServiceError("PARTNER_NOT_FOUND", "提携先が見つかりません", 422);
  }

  const warnings: string[] = [];
  const company = await prisma.company.create({
    data: {
      name: input.name,
      code,
      partnerId: input.partnerId || null,
      address: input.address || null,
      contactName: input.contact?.name ?? null,
      contractPlan: input.plan,
      seatLimit: input.seatLimit ?? defaultSeats(input.plan),
      contractStatus: input.contractStatus,
      contractStartsAt: input.contractStartsAt ?? new Date(),
      contractEndsAt: input.contractEndsAt ?? null,
      billingMethod: input.billing?.method ?? "INVOICE",
      billingCustomerId: input.billing?.customerId || null,
      billingSubscriptionId: input.billing?.subscriptionId || null,
      provisionedBy: actor.via,
    },
  });
  await audit(actor.actorId, "COMPANY_CREATED", { companyId: company.id, targetType: "Company", targetId: company.id, detail: `${company.name}（${actor.via}）` });

  let contactUserId: string | null = null;
  if (input.contact) {
    const email = input.contact.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.role !== "STAFF") {
      warnings.push(`${email} は別の役割のアカウントとして登録済みのため、担当者アカウントを発行しませんでした`);
    } else {
      const user = existing ?? (await prisma.user.create({ data: { email, name: input.contact.name, role: "STAFF", organization: company.name } }));
      await prisma.companyAssignment.upsert({ where: { userId_companyId: { userId: user.id, companyId: company.id } }, update: {}, create: { userId: user.id, companyId: company.id, role: "STAFF" } });
      contactUserId = user.id;
      if (!existing) await sendPasswordLink(user.id, "SETUP", { actorId: actor.actorId, trigger: actor.via === "ADMIN" ? "MANUAL" : "API" });
    }
  }
  if (input.implementerEmail) {
    const imp = await prisma.user.findUnique({ where: { email: input.implementerEmail.toLowerCase() } });
    if (imp?.role === "IMPLEMENTER" && imp.isActive) {
      await prisma.companyAssignment.create({ data: { userId: imp.id, companyId: company.id, role: "IMPLEMENTER" } });
    } else {
      warnings.push(`実施者 ${input.implementerEmail} が見つからないため、実施者は未割当です`);
    }
  }
  return { company, created: true, contactUserId, warnings };
}

// ---------------------------------------------------------------------------
// 契約の変更（状態・プラン・人数枠）
// ---------------------------------------------------------------------------

export const contractPatchSchema = z.object({
  contractStatus: z.enum(CONTRACT_STATUSES).optional(),
  plan: z.enum(PLAN_CODES as [string, ...string[]]).optional(),
  seatLimit: z.number().int().min(1).max(100000).nullable().optional(),
  contractEndsAt: z.coerce.date().nullable().optional(),
  billingMethod: z.enum(["INVOICE", "STRIPE"]).optional(),
});

export async function updateContract(companyId: string, raw: z.input<typeof contractPatchSchema>, actor: Actor) {
  const patch = contractPatchSchema.parse(raw);
  const company = await prisma.company.findUnique({ where: { id: companyId }, include: { _count: { select: { employees: true } } } });
  if (!company) throw new ServiceError("NOT_FOUND", "企業が見つかりません", 404);
  const warnings: string[] = [];
  if (patch.seatLimit != null && patch.seatLimit < company._count.employees) {
    warnings.push(`契約人数枠（${patch.seatLimit}名）が登録済み受検者数（${company._count.employees}名）を下回っています。新規登録はできません。`);
  }
  const updated = await prisma.company.update({
    where: { id: companyId },
    data: {
      contractStatus: patch.contractStatus,
      contractPlan: patch.plan,
      seatLimit: patch.seatLimit,
      contractEndsAt: patch.contractEndsAt,
      billingMethod: patch.billingMethod,
    },
  });
  await audit(actor.actorId, "CONTRACT_UPDATED", { companyId, targetType: "Company", targetId: companyId, detail: `${JSON.stringify(patch)}（${actor.via}）` });
  return { company: updated, warnings };
}

export async function setContractStatusBySubscription(subscriptionId: string, status: ContractStatus, extra: { seatLimit?: number | null; contractEndsAt?: Date | null } = {}) {
  const company = await prisma.company.findUnique({ where: { billingSubscriptionId: subscriptionId } });
  if (!company) return null;
  return updateContract(company.id, { contractStatus: status, ...extra }, { actorId: null, via: "WEBHOOK" });
}

// ---------------------------------------------------------------------------
// 受検者の一括登録（契約人数枠のチェック付き）
// ---------------------------------------------------------------------------

export const employeeRowSchema = z.object({
  employeeNo: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(50),
  email: z.email(),
  sex: z.enum(["MALE", "FEMALE"]),
  department: z.string().trim().max(50).optional().nullable(),
  birthYear: z.number().int().min(1900).max(2100).optional().nullable(),
});
export type EmployeeRow = z.infer<typeof employeeRowSchema>;

/** CSV 1 行（社員番号,氏名,メールアドレス,性別,部署名,生年）を解釈する */
export function parseEmployeeCsv(text: string): { rows: { line: number; row: EmployeeRow }[]; errors: string[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim());
  const rows: { line: number; row: EmployeeRow }[] = [];
  const errors: string[] = [];
  lines.forEach((line, i) => {
    if (!line) return;
    const cols = line.split(",").map((c) => c.trim());
    if (i === 0 && cols[0] === "社員番号") return;
    const [employeeNo, name, email, sexRaw, department, birthYear] = cols;
    const sex = ["男", "男性", "M", "MALE"].includes(sexRaw ?? "") ? "MALE" : ["女", "女性", "F", "FEMALE"].includes(sexRaw ?? "") ? "FEMALE" : sexRaw;
    const parsed = employeeRowSchema.safeParse({
      employeeNo,
      name,
      email: (email ?? "").toLowerCase(),
      sex,
      department: department || null,
      birthYear: birthYear ? Number(birthYear) : null,
    });
    if (parsed.success) rows.push({ line: i + 1, row: parsed.data });
    else errors.push(`${i + 1}行目: 形式が正しくありません（${line}）`);
  });
  return { rows, errors };
}

export async function importEmployees(companyId: string, rows: { line: number; row: EmployeeRow }[], actor: Actor) {
  const company = await prisma.company.findUnique({ where: { id: companyId }, include: { _count: { select: { employees: true } } } });
  if (!company) throw new ServiceError("NOT_FOUND", "企業が見つかりません", 404);
  if (!isServiceEnabled(company.contractStatus)) throw new ServiceError("CONTRACT_INACTIVE", "契約が停止中のため登録できません", 409);
  if (rows.length > 1000) throw new ServiceError("TOO_MANY", "一度に登録できるのは 1,000 名までです", 422);

  let remaining = seatsRemaining(company.seatLimit, company._count.employees);
  const errors: string[] = [];
  const createdIds: string[] = [];
  for (const { line, row } of rows) {
    if (remaining <= 0) {
      errors.push(`${line}行目: 契約人数枠（${company.seatLimit}名）を超えるため登録できません`);
      continue;
    }
    if (await prisma.user.findUnique({ where: { email: row.email } })) {
      errors.push(`${line}行目: ${row.email} は既に登録されています`);
      continue;
    }
    if (await prisma.employee.findUnique({ where: { companyId_employeeNo: { companyId, employeeNo: row.employeeNo } } })) {
      errors.push(`${line}行目: 社員番号 ${row.employeeNo} は既に登録されています`);
      continue;
    }
    const dept = row.department
      ? await prisma.department.upsert({ where: { companyId_name: { companyId, name: row.department } }, update: {}, create: { companyId, name: row.department } })
      : null;
    // 受検者はパスワードを持たない（個人専用 URL でのみ利用）
    const user = await prisma.user.create({
      data: {
        email: row.email,
        name: row.name,
        role: "EMPLOYEE",
        employee: { create: { companyId, departmentId: dept?.id, employeeNo: row.employeeNo, sex: row.sex, birthYear: row.birthYear ?? null } },
      },
      include: { employee: true },
    });
    createdIds.push(user.employee!.id);
    remaining--;
  }

  // 実施中で案内済みの実施回があれば、追加された受検者にも案内メールを送る
  let mail: SendSummary | null = null;
  if (createdIds.length) {
    const running = (await prisma.campaign.findMany({ where: { companyId, status: "OPEN", invitationSentAt: { not: null } } })).find((c) => isAnswerable(c));
    if (running) mail = await sendExamMails({ campaignId: running.id, kind: "INVITATION", employeeIds: createdIds, actorId: actor.actorId, trigger: actor.via === "ADMIN" ? "MANUAL" : "API" });
  }
  await audit(actor.actorId, "EMPLOYEES_IMPORTED", { companyId, detail: `${createdIds.length}名登録 / エラー${errors.length}件（${actor.via}）` });
  return { created: createdIds.length, errors, mail };
}

/**
 * 受検者のメールアドレス修正。権限判定（policy.canCorrectEmployeeEmail）は呼び出し側で行う。
 * 旧アドレス宛ての URL はすべて無効化し、実施中の実施回があれば新しい URL を新アドレスへ送る。
 */
export async function correctEmployeeEmail(employeeId: string, newEmailRaw: string, actor: Actor) {
  const email = z.email("メールアドレスの形式が正しくありません").parse(newEmailRaw.trim().toLowerCase());
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, include: { user: true } });
  if (!employee) throw new ServiceError("NOT_FOUND", "受検者が見つかりません", 404);
  const owner = await prisma.user.findUnique({ where: { email } });
  if (owner && owner.id !== employee.userId) throw new ServiceError("EMAIL_TAKEN", "このメールアドレスは既に使われています", 409);
  const before = employee.user.email;
  await prisma.user.update({ where: { id: employee.userId }, data: { email, emailStatus: "OK", emailStatusDetail: null, emailStatusAt: new Date() } });
  await revokeAllLinks(employee.id);
  await audit(actor.actorId, "EMPLOYEE_EMAIL_CORRECTED", { companyId: employee.companyId, targetType: "Employee", targetId: employee.id, detail: `${before} → ${email}` });

  const running = (await prisma.campaign.findMany({ where: { companyId: employee.companyId, status: "OPEN" } })).find((c) => isAnswerable(c));
  if (!running) return { mail: null };
  await reissueLink(employee.id, running.id, employee.companyId);
  const response = await prisma.response.findUnique({ where: { campaignId_employeeId: { campaignId: running.id, employeeId: employee.id } }, select: { status: true } });
  const kind = response && response.status !== "NOT_STARTED" ? "RESEND" : "INVITATION";
  const mail = await sendExamMails({ campaignId: running.id, kind, employeeIds: [employee.id], actorId: actor.actorId });
  return { mail };
}

// ---------------------------------------------------------------------------
// 実施回
// ---------------------------------------------------------------------------

export const campaignSchema = z.object({
  name: z.string().trim().min(1, "名称を入力してください").max(100),
  questionnaire: z.enum(["BJSQ57", "BJSQ80"]),
  highStressMethod: z.enum(["SUM", "CONVERTED"]).default("SUM"),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  resultGraceDays: z.number().int().min(0).max(90).default(0),
  autoInvite: z.boolean().default(true),
});

export async function createCampaign(companyId: string, raw: z.input<typeof campaignSchema>, actor: Actor) {
  const d = campaignSchema.parse(raw);
  if (d.endsAt <= d.startsAt) throw new ServiceError("INVALID_PERIOD", "終了日は開始日より後にしてください", 422);
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new ServiceError("NOT_FOUND", "企業が見つかりません", 404);
  if (!isServiceEnabled(company.contractStatus)) throw new ServiceError("CONTRACT_INACTIVE", "契約が停止中のため実施回を作成できません", 409);
  const campaign = await prisma.campaign.create({ data: { companyId, ...d, status: "OPEN" } });
  await audit(actor.actorId, "CAMPAIGN_CREATED", { companyId, targetType: "Campaign", targetId: campaign.id, detail: `${campaign.name}（${actor.via}）` });
  return campaign;
}

/**
 * 実施回の終了・再開。
 * 終了: 終了日時を現在に繰り上げる → 個人専用 URL は猶予日数の経過後に無効になる。
 * 再開: 終了日時が過ぎていれば 7 日後まで延長する。
 */
export async function setCampaignStatus(companyId: string, campaignId: string, status: "OPEN" | "CLOSED", actor: Actor) {
  const c = await prisma.campaign.findFirst({ where: { id: campaignId, companyId } });
  if (!c) throw new ServiceError("NOT_FOUND", "実施回が見つかりません", 404);
  const now = new Date();
  const endsAt = status === "CLOSED" ? (c.endsAt > now ? now : c.endsAt) : c.endsAt < now ? new Date(now.getTime() + 7 * 86400_000) : c.endsAt;
  await prisma.campaign.update({ where: { id: c.id }, data: { status, endsAt } });
  await audit(actor.actorId, status === "OPEN" ? "CAMPAIGN_OPENED" : "CAMPAIGN_CLOSED", { companyId, targetType: "Campaign", targetId: campaignId });
}

/**
 * 定期ジョブ: 開始日を迎えた実施回（autoInvite）の案内メールを送信する。
 * 本番では EventBridge Scheduler 等から /api/v1/jobs/dispatch を 15 分おきに呼ぶ想定。
 */
export async function dispatchDueInvitations() {
  const now = new Date();
  const due = await prisma.campaign.findMany({
    where: { status: "OPEN", autoInvite: true, invitationSentAt: null, startsAt: { lte: now }, endsAt: { gte: now } },
    include: { company: true },
  });
  const results = [];
  for (const c of due) {
    if (!isServiceEnabled(c.company.contractStatus)) continue;
    const s = await sendExamMails({ campaignId: c.id, kind: "INVITATION", trigger: "AUTO" });
    results.push({ campaignId: c.id, company: c.company.name, ...s });
  }
  return results;
}

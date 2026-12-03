"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";
import { CONTRACT_STATUSES, PLAN_CODES } from "@/lib/constants";
import { isAnswerable } from "@/lib/campaign";
import {
  correctEmployeeEmail,
  createCampaign as createCampaignSvc,
  importEmployees as importEmployeesSvc,
  parseEmployeeCsv,
  provisionCompany,
  setCampaignStatus as setCampaignStatusSvc,
  updateContract as updateContractSvc,
} from "@/server/companies";
import { reissueLink, sendExamMails, summaryMessage } from "@/server/links";
import { sendPasswordLink } from "@/server/accounts";
import { issueApiKey as issueApiKeySvc } from "@/server/api";
import { ServiceError } from "@/server/errors";

export type FormState = { ok?: boolean; error?: string; message?: string; detail?: string[] };

const asAdmin = (id: string) => ({ actorId: id, via: "ADMIN" as const });
const showSetupUrl = () => process.env.MAIL_DRIVER !== "ses";

function toState(e: unknown): FormState {
  if (e instanceof ServiceError) return { error: e.message };
  if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "入力内容が正しくありません" };
  throw e;
}

const optInt = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : Number(v));

// ---------------- 契約企業 ----------------

export async function createCompany(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  let companyId: string;
  try {
    const contactEmail = String(fd.get("contactEmail") ?? "").trim();
    const out = await provisionCompany(
      {
        name: String(fd.get("name") ?? ""),
        code: String(fd.get("code") ?? "").trim() || undefined,
        partnerId: String(fd.get("partnerId") ?? "") || null,
        address: String(fd.get("address") ?? "") || null,
        plan: String(fd.get("plan") ?? "STANDARD"),
        seatLimit: optInt(fd.get("seatLimit")),
        contractStatus: z.enum(CONTRACT_STATUSES).catch("ACTIVE").parse(fd.get("contractStatus")),
        billing: { method: "INVOICE" },
        contact: contactEmail ? { name: String(fd.get("contactName") ?? "").trim() || "ご担当者", email: contactEmail } : null,
      },
      asAdmin(admin.id),
    );
    companyId = out.company.id;
  } catch (e) {
    return toState(e);
  }
  redirect(`/admin/companies/${companyId}`);
}

export async function updateContract(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  try {
    const endsAt = String(fd.get("contractEndsAt") ?? "");
    const out = await updateContractSvc(
      companyId,
      {
        contractStatus: z.enum(CONTRACT_STATUSES).parse(fd.get("contractStatus")),
        plan: z.enum(PLAN_CODES as [string, ...string[]]).parse(fd.get("plan")),
        seatLimit: optInt(fd.get("seatLimit")),
        contractEndsAt: endsAt ? new Date(`${endsAt}T23:59:59+09:00`) : null,
        billingMethod: z.enum(["INVOICE", "STRIPE"]).parse(fd.get("billingMethod")),
      },
      asAdmin(admin.id),
    );
    revalidatePath(`/admin/companies/${companyId}`);
    return { ok: true, message: "契約内容を更新しました", detail: out.warnings };
  } catch (e) {
    return toState(e);
  }
}

// ---------------- 部署 ----------------

export async function addDepartment(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  await requireRole("SYSTEM_ADMIN");
  const name = String(fd.get("name") ?? "").trim();
  if (!name) return { error: "部署名を入力してください" };
  await prisma.department.upsert({ where: { companyId_name: { companyId, name } }, update: {}, create: { companyId, name } });
  revalidatePath(`/admin/companies/${companyId}`);
  return { ok: true, message: `部署「${name}」を追加しました` };
}

// ---------------- 実施回 ----------------

export async function createCampaign(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  try {
    const date = (k: string, time: string) => {
      const v = String(fd.get(k) ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ServiceError("INVALID_DATE", "日付を入力してください");
      return new Date(`${v}T${time}+09:00`);
    };
    const campaign = await createCampaignSvc(
      companyId,
      {
        name: String(fd.get("name") ?? ""),
        questionnaire: z.enum(["BJSQ57", "BJSQ80"]).parse(fd.get("questionnaire")),
        highStressMethod: z.enum(["SUM", "CONVERTED"]).parse(fd.get("highStressMethod")),
        startsAt: date("startsAt", "00:00:00"),
        endsAt: date("endsAt", "23:59:59"),
        resultGraceDays: optInt(fd.get("resultGraceDays")) ?? 0,
        autoInvite: fd.get("autoInvite") === "on",
      },
      asAdmin(admin.id),
    );
    let mailMsg = "";
    if (fd.get("sendNow") === "on" && isAnswerable(campaign)) {
      const s = await sendExamMails({ campaignId: campaign.id, kind: "INVITATION", actorId: admin.id });
      mailMsg = s.error ? `（案内メール: ${s.error}）` : `。案内メールを${summaryMessage(s)}`;
    }
    revalidatePath(`/admin/companies/${companyId}`);
    return { ok: true, message: `実施回「${campaign.name}」を作成しました${mailMsg}` };
  } catch (e) {
    return toState(e);
  }
}

export async function setCampaignStatus(companyId: string, campaignId: string, status: "OPEN" | "CLOSED") {
  const admin = await requireRole("SYSTEM_ADMIN");
  await setCampaignStatusSvc(companyId, campaignId, status, asAdmin(admin.id));
  revalidatePath(`/admin/companies/${companyId}`);
}

// ---------------- 担当割当 ----------------

export async function assignUser(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const userId = String(fd.get("userId") ?? "");
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || (user.role !== "IMPLEMENTER" && user.role !== "STAFF")) return { error: "実施者または実施事務従事者を選択してください" };
  await prisma.companyAssignment.upsert({
    where: { userId_companyId: { userId, companyId } },
    update: {},
    create: { userId, companyId, role: user.role },
  });
  await audit(admin.id, "ASSIGNMENT_ADDED", { companyId, targetType: "User", targetId: userId, detail: user.name });
  revalidatePath(`/admin/companies/${companyId}`);
  return { ok: true, message: `${user.name} を担当に追加しました` };
}

export async function unassignUser(companyId: string, userId: string) {
  const admin = await requireRole("SYSTEM_ADMIN");
  await prisma.companyAssignment.deleteMany({ where: { companyId, userId } });
  await audit(admin.id, "ASSIGNMENT_REMOVED", { companyId, targetType: "User", targetId: userId });
  revalidatePath(`/admin/companies/${companyId}`);
}

// ---------------- 受検者 ----------------

/** CSV（社員番号,氏名,メールアドレス,性別,部署名,生年）で一括登録。受検者にパスワードは発行しない。 */
export async function importEmployees(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const { rows, errors } = parseEmployeeCsv(String(fd.get("csv") ?? ""));
  if (rows.length === 0 && errors.length === 0) return { error: "CSV を入力してください" };
  try {
    const out = await importEmployeesSvc(companyId, rows, asAdmin(admin.id));
    revalidatePath(`/admin/companies/${companyId}`);
    const mail = out.mail ? `実施中の実施回の案内メールを${summaryMessage(out.mail)}` : "案内メールは実施回の開始時（または「受検案内メール」の送信時）に届きます。";
    return {
      ok: out.created > 0,
      message: `${out.created} 名を登録しました。${mail}`,
      detail: [...errors, ...out.errors],
      error: out.created === 0 ? "登録できた行がありません" : undefined,
    };
  } catch (e) {
    return toState(e);
  }
}

export async function adminCorrectEmail(companyId: string, employeeId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const employee = await prisma.employee.findFirst({ where: { id: employeeId, companyId } });
  if (!employee) return { error: "受検者が見つかりません" };
  try {
    const out = await correctEmployeeEmail(employeeId, String(fd.get("email") ?? ""), asAdmin(admin.id));
    revalidatePath(`/admin/companies/${companyId}`);
    return { ok: true, message: out.mail ? `修正し、${summaryMessage(out.mail)}` : "修正しました（旧アドレス宛ての URL は無効化済み）" };
  } catch (e) {
    return toState(e);
  }
}

/** URL の再発行: 旧 URL を即時無効化し、新しい URL を本人の登録アドレスへ送る（漏えいが疑われる場合） */
export async function reissueEmployeeLink(companyId: string, employeeId: string): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const campaign = await prisma.campaign.findFirst({ where: { companyId }, orderBy: { startsAt: "desc" } });
  const employee = await prisma.employee.findFirst({ where: { id: employeeId, companyId } });
  if (!campaign || !employee) return { error: "実施回または受検者が見つかりません" };
  await reissueLink(employeeId, campaign.id, companyId);
  await audit(admin.id, "LINK_REISSUED", { companyId, targetType: "Employee", targetId: employeeId });
  const s = await sendExamMails({ campaignId: campaign.id, kind: "RESEND", employeeIds: [employeeId], actorId: admin.id });
  revalidatePath(`/admin/companies/${companyId}`);
  return s.error ? { ok: true, message: `旧URLを無効化しました（${s.error}のためメールは未送信）` } : { ok: true, message: "旧URLを無効化し、新しいURLを送信しました" };
}

// ---------------- 管理者アカウント ----------------

const accountSchema = z.object({
  role: z.enum(["IMPLEMENTER", "STAFF", "SYSTEM_ADMIN"]),
  name: z.string().trim().min(1, "氏名を入力してください").max(50),
  email: z.email("メールアドレスの形式が正しくありません"),
  qualification: z.string().optional(),
  organization: z.string().trim().max(100).optional(),
});

/** アカウント発行: パスワードは発行者も知らない。本人がメールの設定用 URL（72時間・1回限り）で設定する。 */
export async function createAccount(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const parsed = accountSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.role === "IMPLEMENTER" && !d.qualification) return { error: "実施者は資格（医師・保健師等）の選択が必須です" };
  const email = d.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return { error: "このメールアドレスは既に登録されています" };
  const u = await prisma.user.create({
    data: {
      email,
      name: d.name,
      role: d.role,
      qualification: d.role === "IMPLEMENTER" ? d.qualification : null,
      organization: d.organization || null,
    },
  });
  await audit(admin.id, "ACCOUNT_CREATED", { targetType: "User", targetId: u.id, detail: `${d.role} ${email}` });
  const link = await sendPasswordLink(u.id, "SETUP", { actorId: admin.id });
  revalidatePath("/admin/accounts");
  return {
    ok: true,
    message: `${d.name}（${email}）のアカウントを発行し、パスワード設定メールを送信しました。`,
    detail: showSetupUrl() ? [`メール実送信なしの環境のため設定用URLを表示します: ${link.url}`] : undefined,
  };
}

export async function resendAccountSetup(userId: string): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u || u.role === "EMPLOYEE") return { error: "対象外のアカウントです" };
  const link = await sendPasswordLink(u.id, u.passwordHash ? "RESET" : "SETUP", { actorId: admin.id });
  await audit(admin.id, "ACCOUNT_SETUP_RESENT", { targetType: "User", targetId: u.id });
  return { ok: true, message: showSetupUrl() ? `送信しました（URL: ${link.url}）` : "送信しました" };
}

export async function setAccountActive(userId: string, active: boolean) {
  const admin = await requireRole("SYSTEM_ADMIN");
  if (userId === admin.id) return;
  await prisma.user.update({ where: { id: userId }, data: { isActive: active } });
  await audit(admin.id, active ? "ACCOUNT_ENABLED" : "ACCOUNT_DISABLED", { targetType: "User", targetId: userId });
  revalidatePath("/admin/accounts");
}

// ---------------- 外部連携（API キー） ----------------

export async function issueApiKey(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (!name) return { error: "用途（名前）を入力してください" };
  const key = await issueApiKeySvc(name, admin.id);
  revalidatePath("/admin/integrations");
  return { ok: true, message: "API キーを発行しました。この画面を閉じると二度と表示されません。", detail: [key.plain] };
}

export async function revokeApiKey(id: string) {
  const admin = await requireRole("SYSTEM_ADMIN");
  await prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  await audit(admin.id, "API_KEY_REVOKED", { targetType: "ApiKey", targetId: id });
  revalidatePath("/admin/integrations");
}

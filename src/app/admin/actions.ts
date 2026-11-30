"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, requireRole } from "@/lib/auth";

export type FormState = { ok?: boolean; error?: string; message?: string; detail?: string[] };

function tempPassword() {
  // 紛らわしい文字（0/O, 1/l/I）を除いた 12 文字
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

// ---------------- 契約企業 ----------------

const companySchema = z.object({
  name: z.string().trim().min(1, "企業名を入力してください").max(100),
  code: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,30}$/, "企業コードは半角英小文字・数字・ハイフン 3〜30 文字"),
  partnerId: z.string().optional(),
  address: z.string().trim().max(200).optional(),
  contactName: z.string().trim().max(100).optional(),
});

export async function createCompany(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const parsed = companySchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { partnerId, ...rest } = parsed.data;
  if (await prisma.company.findUnique({ where: { code: rest.code } })) return { error: "この企業コードは既に使われています" };
  const c = await prisma.company.create({ data: { ...rest, partnerId: partnerId || null } });
  await audit(admin.id, "COMPANY_CREATED", { companyId: c.id, targetType: "Company", targetId: c.id, detail: c.name });
  redirect(`/admin/companies/${c.id}`);
}

export async function setCompanyState(companyId: string, state: "ACTIVE" | "SUSPENDED") {
  const admin = await requireRole("SYSTEM_ADMIN");
  await prisma.company.update({ where: { id: companyId }, data: { contractState: state } });
  await audit(admin.id, state === "ACTIVE" ? "COMPANY_ACTIVATED" : "COMPANY_SUSPENDED", { companyId });
  revalidatePath(`/admin/companies/${companyId}`);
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

const campaignSchema = z.object({
  name: z.string().trim().min(1, "名称を入力してください").max(100),
  questionnaire: z.enum(["BJSQ57", "BJSQ80"]),
  highStressMethod: z.enum(["SUM", "CONVERTED"]),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "開始日を入力してください"),
  endsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "終了日を入力してください"),
});

export async function createCampaign(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const parsed = campaignSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const startsAt = new Date(`${d.startsAt}T00:00:00+09:00`);
  const endsAt = new Date(`${d.endsAt}T23:59:59+09:00`);
  if (endsAt <= startsAt) return { error: "終了日は開始日より後にしてください" };
  const c = await prisma.campaign.create({
    data: { companyId, name: d.name, questionnaire: d.questionnaire, highStressMethod: d.highStressMethod, startsAt, endsAt, status: "OPEN" },
  });
  await audit(admin.id, "CAMPAIGN_CREATED", { companyId, targetType: "Campaign", targetId: c.id, detail: c.name });
  revalidatePath(`/admin/companies/${companyId}`);
  return { ok: true, message: `実施回「${c.name}」を作成しました` };
}

export async function setCampaignStatus(companyId: string, campaignId: string, status: "OPEN" | "CLOSED") {
  const admin = await requireRole("SYSTEM_ADMIN");
  await prisma.campaign.update({ where: { id: campaignId, companyId }, data: { status } });
  await audit(admin.id, status === "OPEN" ? "CAMPAIGN_OPENED" : "CAMPAIGN_CLOSED", { companyId, targetType: "Campaign", targetId: campaignId });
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

// ---------------- 従業員の一括登録（CSV） ----------------

/**
 * 1行 = 社員番号,氏名,メールアドレス,性別(男/女),部署名,生年(任意)
 * 登録した従業員には初期パスワード付きの案内メールを送信する（デモでは送信ログに記録）。
 */
export async function importEmployees(companyId: string, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) return { error: "企業が見つかりません" };
  const text = String(fd.get("csv") ?? "").replace(/^﻿/, "");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "CSV を入力してください" };
  if (lines.length > 1000) return { error: "一度に登録できるのは 1,000 行までです" };

  const errors: string[] = [];
  let created = 0;
  for (const [i, line] of lines.entries()) {
    const cols = line.split(",").map((c) => c.trim());
    if (i === 0 && cols[0] === "社員番号") continue; // ヘッダー行
    const [employeeNo, name, emailRaw, sexRaw, deptName, birthYearRaw] = cols;
    const email = (emailRaw ?? "").toLowerCase();
    const sex = sexRaw === "男" || sexRaw === "男性" || sexRaw === "M" ? "MALE" : sexRaw === "女" || sexRaw === "女性" || sexRaw === "F" ? "FEMALE" : null;
    if (!employeeNo || !name || !z.email().safeParse(email).success || !sex) {
      errors.push(`${i + 1}行目: 形式が正しくありません（${line}）`);
      continue;
    }
    if (await prisma.user.findUnique({ where: { email } })) {
      errors.push(`${i + 1}行目: ${email} は既に登録されています`);
      continue;
    }
    const dept = deptName
      ? await prisma.department.upsert({ where: { companyId_name: { companyId, name: deptName } }, update: {}, create: { companyId, name: deptName } })
      : null;
    const pw = tempPassword();
    await prisma.user.create({
      data: {
        email,
        name,
        role: "EMPLOYEE",
        passwordHash: await bcrypt.hash(pw, 12),
        mustChangePw: true,
        employee: {
          create: { companyId, departmentId: dept?.id, employeeNo, sex, birthYear: birthYearRaw ? Number(birthYearRaw) || null : null },
        },
      },
    });
    await prisma.mailLog.create({
      data: {
        companyId,
        toEmail: email,
        toName: name,
        kind: "INVITATION",
        sentById: admin.id,
        subject: `【${company.name}】ストレスチェック受検アカウントのご案内`,
        body: `${name} 様\n\nストレスチェック受検用アカウントを発行しました。\nログインID: ${email}\n初期パスワード: ${pw}\n\n初回ログイン後にパスワードを変更してください。`,
      },
    });
    created++;
  }
  await audit(admin.id, "EMPLOYEES_IMPORTED", { companyId, detail: `${created}名登録 / エラー${errors.length}件` });
  revalidatePath(`/admin/companies/${companyId}`);
  return { ok: created > 0, message: `${created} 名を登録し、案内メールを送信しました。`, detail: errors, error: created === 0 ? "登録できた行がありません" : undefined };
}

// ---------------- 管理者アカウント発行 ----------------

const accountSchema = z.object({
  role: z.enum(["IMPLEMENTER", "STAFF", "SYSTEM_ADMIN"]),
  name: z.string().trim().min(1, "氏名を入力してください").max(50),
  email: z.email("メールアドレスの形式が正しくありません"),
  qualification: z.string().optional(),
  organization: z.string().trim().max(100).optional(),
});

export async function createAccount(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireRole("SYSTEM_ADMIN");
  const parsed = accountSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.role === "IMPLEMENTER" && !d.qualification) return { error: "実施者は資格（医師・保健師等）の選択が必須です" };
  const email = d.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return { error: "このメールアドレスは既に登録されています" };
  const pw = tempPassword();
  const u = await prisma.user.create({
    data: {
      email,
      name: d.name,
      role: d.role,
      qualification: d.role === "IMPLEMENTER" ? d.qualification : null,
      organization: d.organization || null,
      passwordHash: await bcrypt.hash(pw, 12),
      mustChangePw: true,
    },
  });
  await audit(admin.id, "ACCOUNT_CREATED", { targetType: "User", targetId: u.id, detail: `${d.role} ${email}` });
  revalidatePath("/admin/accounts");
  return { ok: true, message: `${d.name}（${email}）のアカウントを発行しました。初期パスワード: ${pw}（この画面でのみ表示されます）` };
}

export async function setAccountActive(userId: string, active: boolean) {
  const admin = await requireRole("SYSTEM_ADMIN");
  if (userId === admin.id) return;
  await prisma.user.update({ where: { id: userId }, data: { isActive: active } });
  await audit(admin.id, active ? "ACCOUNT_ENABLED" : "ACCOUNT_DISABLED", { targetType: "User", targetId: userId });
  revalidatePath("/admin/accounts");
}

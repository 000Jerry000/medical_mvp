import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { prisma } from "./db";
import { readSession } from "./session";
import type { Role } from "./constants";
import type { Actor } from "./policy";
import { hasCompanyAccess } from "./policy";
import { linkState } from "./campaign";
import { isServiceEnabled } from "./contract";

export type CurrentUser = Actor & {
  name: string;
  email: string;
  qualification: string | null;
  organization: string | null;
};

/** リクエスト内でメモ化された現在ユーザー取得。未ログイン・無効アカウントはログイン画面へ。 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const session = await readSession();
  if (!session) redirect("/login");
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: { assignments: true, employee: true },
  });
  if (!user || !user.isActive) redirect("/login");

  // 受検者: 入室に使った個人専用 URL が今も有効か毎リクエスト確認する
  // （実施期間終了・再発行・契約停止で即座に利用できなくなる）
  let campaignId: string | null = null;
  if (user.role === "EMPLOYEE") {
    if (!session.lid) redirect("/login");
    const link = await prisma.examLink.findUnique({ where: { id: session.lid }, include: { campaign: true, company: true } });
    if (!link || link.employeeId !== user.employee?.id) redirect("/link?state=REVOKED");
    const state = linkState(link, link.campaign, isServiceEnabled(link.company.contractStatus));
    if (state !== "VALID") redirect(`/link?state=${state}`);
    campaignId = link.campaignId;
  }

  return {
    id: user.id,
    role: user.role as Role,
    name: user.name,
    email: user.email,
    qualification: user.qualification,
    organization: user.organization,
    companyIds: user.assignments.map((a) => a.companyId),
    employeeId: user.employee?.id ?? null,
    campaignId,
  };
});

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!roles.includes(user.role)) redirect("/forbidden");
  return user;
}

/** テナント境界チェック。担当外企業の ID を指定された場合は 404 とし、存在有無も漏らさない。 */
export function assertCompanyAccess(user: CurrentUser, companyId: string) {
  if (!hasCompanyAccess(user, companyId)) notFound();
}

export { audit } from "@/server/audit";

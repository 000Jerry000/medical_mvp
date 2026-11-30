import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { prisma } from "./db";
import { readSession } from "./session";
import type { Role } from "./constants";
import type { Actor } from "./policy";
import { hasCompanyAccess } from "./policy";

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
  return {
    id: user.id,
    role: user.role as Role,
    name: user.name,
    email: user.email,
    qualification: user.qualification,
    organization: user.organization,
    companyIds: user.assignments.map((a) => a.companyId),
    employeeId: user.employee?.id ?? null,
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

export async function audit(
  userId: string | null,
  action: string,
  opts: { companyId?: string; targetType?: string; targetId?: string; detail?: string } = {},
) {
  await prisma.auditLog.create({ data: { userId, action, ...opts } });
}

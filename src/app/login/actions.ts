"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSession, destroySession, readSession } from "@/lib/session";
import { ROLE_HOME, type Role } from "@/lib/constants";
import { audit } from "@/lib/auth";

export type LoginState = { error?: string; email?: string };

const schema = z.object({
  email: z.email("メールアドレスの形式が正しくありません"),
  password: z.string().min(1, "パスワードを入力してください"),
});

// デモ用の簡易ロックアウト（本番は Redis 等で共有し、IP 単位の制限も併用する）
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 5;
const DUMMY_HASH = bcrypt.hashSync("timing-equalizer", 12);
const LOCK_MS = 15 * 60 * 1000;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const lock = failures.get(email);
  if (lock && lock.until > Date.now()) {
    return { error: "ログイン試行回数が上限に達しました。15分後に再度お試しください。", email };
  }

  const user = await prisma.user.findUnique({ where: { email } });
  // ユーザーの存在有無で応答時間が変わらないよう、存在しない場合もハッシュ比較を行う
  // 受検者はパスワードを持たない（passwordHash = null → 常に失敗）
  const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !ok || !user.isActive || !user.passwordHash || user.role === "EMPLOYEE") {
    const f = failures.get(email) ?? { count: 0, until: 0 };
    f.count += 1;
    if (f.count >= MAX_FAILURES) {
      f.until = Date.now() + LOCK_MS;
      f.count = 0;
    }
    failures.set(email, f);
    await audit(user?.id ?? null, "LOGIN_FAILED", { detail: email });
    return { error: "メールアドレスまたはパスワードが正しくありません。", email };
  }

  failures.delete(email);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession({ userId: user.id, role: user.role as Role });
  await audit(user.id, "LOGIN");
  redirect(ROLE_HOME[user.role as Role]);
}

export async function logout() {
  const s = await readSession();
  if (s) await audit(s.userId, "LOGOUT");
  await destroySession();
  redirect("/login");
}

/**
 * デモ専用（DEMO_MODE=true のときだけ有効）: 受検者の個人専用 URL を発行して開く。
 * 本番では受検者の URL はメールでのみ届き、画面から取得する手段はない。
 */
export async function openDemoEmployeeLink(email: string) {
  if (process.env.DEMO_MODE !== "true") redirect("/login");
  const { getOrIssueLink, enterWithToken } = await import("@/server/links");
  const user = await prisma.user.findUnique({ where: { email }, include: { employee: true } });
  if (!user?.employee) redirect("/login");
  const campaign = await prisma.campaign.findFirst({ where: { companyId: user.employee.companyId }, orderBy: { startsAt: "desc" } });
  if (!campaign) redirect("/login");
  const link = await getOrIssueLink(user.employee.id, campaign.id, campaign.companyId);
  redirect(await enterWithToken(link.token));
}

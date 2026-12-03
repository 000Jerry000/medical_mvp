import "server-only";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { hashToken, isWellFormedToken, randomToken } from "@/lib/tokens";
import { fmtDateTime } from "@/components/ui";
import { getBaseUrl } from "./base-url";
import { deliver } from "./mail/send";
import { accountMail } from "./mail/templates";
import { audit } from "./audit";

const SETUP_TTL_MS = 72 * 3600_000; // 初期設定: 72時間
const RESET_TTL_MS = 60 * 60_000; // 再設定: 1時間

export const PASSWORD_RULE = "10文字以上で、英字と数字を両方含めてください";
export function isStrongPassword(pw: string): boolean {
  return pw.length >= 10 && pw.length <= 128 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
}

/**
 * パスワード設定用 URL を発行してメール送信する。
 * 戻り値の url は、メールを実送信しない環境（MAIL_DRIVER=log）で管理画面に表示するためだけに使う。
 */
export async function sendPasswordLink(userId: string, purpose: "SETUP" | "RESET", opts: { actorId?: string | null; trigger?: "MANUAL" | "AUTO" | "API" | "SELF_SERVICE" } = {}) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.role === "EMPLOYEE") throw new Error("受検者にはパスワードを設定しません");
  // 未使用の古いトークンは無効化
  await prisma.userToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
  const token = randomToken();
  const expiresAt = new Date(Date.now() + (purpose === "SETUP" ? SETUP_TTL_MS : RESET_TTL_MS));
  await prisma.userToken.create({ data: { userId, purpose, tokenHash: hashToken(token), expiresAt } });
  const url = `${await getBaseUrl()}/account/password/${token}`;
  const kind = purpose === "SETUP" ? "ACCOUNT_SETUP" : "PASSWORD_RESET";
  const mail = accountMail(kind, user.name, url, fmtDateTime(expiresAt), user.email);
  const res = await deliver({
    to: user.email,
    toName: user.name,
    subject: mail.subject,
    text: mail.text,
    secrets: [url, token],
    kind,
    userId: user.id,
    sentById: opts.actorId ?? null,
    trigger: opts.trigger ?? "MANUAL",
  });
  return { url, status: res.status };
}

export async function inspectPasswordToken(token: string) {
  if (!isWellFormedToken(token)) return null;
  const t = await prisma.userToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!t || t.usedAt || t.expiresAt < new Date() || !t.user.isActive) return null;
  return { purpose: t.purpose as "SETUP" | "RESET", email: t.user.email, name: t.user.name };
}

export async function consumePasswordToken(token: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isStrongPassword(password)) return { ok: false, error: `パスワードは${PASSWORD_RULE}` };
  if (!isWellFormedToken(token)) return { ok: false, error: "URL が無効です" };
  const t = await prisma.userToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!t || t.usedAt || t.expiresAt < new Date() || !t.user.isActive) return { ok: false, error: "URL の有効期限が切れているか、既に使用されています" };
  // 使用済みへの更新を条件付きで行い、同じ URL の同時使用を防ぐ
  const claimed = await prisma.userToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) return { ok: false, error: "URL は既に使用されています" };
  await prisma.user.update({ where: { id: t.userId }, data: { passwordHash: await bcrypt.hash(password, 12), mustChangePw: false } });
  await audit(t.userId, t.purpose === "SETUP" ? "PASSWORD_SET" : "PASSWORD_RESET");
  return { ok: true };
}

/** パスワード再設定の受付（公開フォーム）。登録有無にかかわらず呼び出し側は同じ応答を返す */
export async function requestPasswordReset(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.role === "EMPLOYEE") return;
  const recent = await prisma.mailLog.count({ where: { userId: user.id, kind: "PASSWORD_RESET", createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  if (recent >= 3) return;
  await sendPasswordLink(user.id, "RESET", { trigger: "SELF_SERVICE" });
  await audit(user.id, "PASSWORD_RESET_REQUESTED");
}

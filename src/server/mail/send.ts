import "server-only";
import { prisma } from "@/lib/db";
import { getMailDriver } from "./drivers";
import { redact } from "./templates";

export type DeliverInput = {
  to: string;
  toName: string;
  subject: string;
  text: string;
  /** 記録時に伏せ字にする文字列（個人専用 URL・設定用 URL） */
  secrets: string[];
  kind: string;
  companyId?: string | null;
  campaignId?: string | null;
  employeeId?: string | null;
  userId?: string | null;
  sentById?: string | null;
  trigger?: "MANUAL" | "SELF_SERVICE" | "AUTO" | "API";
};

export type DeliverResult = { id: string; status: string };

/**
 * メールを 1 通送信し、配信状況を MailLog に記録する。
 * - 過去に不達（ハードバウンス）・苦情となった宛先には送信しない（SUPPRESSED）。送信元の評価を守るため。
 * - 本文は URL を伏せ字にして保存する。
 * - 送信に失敗しても例外は投げず FAILED として記録する（一括送信を止めない）。
 */
export async function deliver(input: DeliverInput): Promise<DeliverResult> {
  const user = input.userId ? await prisma.user.findUnique({ where: { id: input.userId }, select: { emailStatus: true, emailStatusDetail: true } }) : null;
  const base = {
    companyId: input.companyId ?? null,
    campaignId: input.campaignId ?? null,
    employeeId: input.employeeId ?? null,
    userId: input.userId ?? null,
    toEmail: input.to,
    toName: input.toName,
    subject: input.subject,
    body: redact(input.text, input.secrets),
    kind: input.kind,
    sentById: input.sentById ?? null,
    trigger: input.trigger ?? "MANUAL",
  };

  if (user && user.emailStatus !== "OK") {
    const log = await prisma.mailLog.create({
      data: { ...base, status: "SUPPRESSED", statusAt: new Date(), statusDetail: `過去の${user.emailStatus === "BOUNCED" ? "不達" : "迷惑メール報告"}のため送信を停止しています。メールアドレスを修正してください。` },
    });
    return { id: log.id, status: log.status };
  }

  const driver = getMailDriver();
  const log = await prisma.mailLog.create({ data: { ...base, status: "QUEUED", provider: driver.name } });
  try {
    const res = await driver.send({ to: input.to, toName: input.toName, subject: input.subject, text: input.text });
    await prisma.mailLog.update({ where: { id: log.id }, data: { status: "SENT", providerMessageId: res.messageId, statusAt: new Date() } });
    if (res.simulatedBounce) {
      await applyDeliveryEvent({ providerMessageId: res.messageId, type: "BOUNCED", permanent: true, detail: res.simulatedBounce, recipients: [input.to] });
      return { id: log.id, status: "BOUNCED" };
    }
    return { id: log.id, status: "SENT" };
  } catch (e) {
    const detail = e instanceof Error ? e.message.slice(0, 500) : String(e);
    await prisma.mailLog.update({ where: { id: log.id }, data: { status: "FAILED", statusDetail: detail, statusAt: new Date() } });
    console.error(`[mail] send failed to=${input.to}: ${detail}`);
    return { id: log.id, status: "FAILED" };
  }
}

export type DeliveryEvent = {
  providerMessageId: string;
  type: "DELIVERED" | "BOUNCED" | "COMPLAINED" | "DELAYED";
  /** ハードバウンス（宛先不明など）。ソフトバウンス（容量超過など）は false */
  permanent?: boolean;
  detail?: string;
  recipients?: string[];
};

const RANK: Record<string, number> = { QUEUED: 0, SENT: 1, DELIVERED: 2, FAILED: 3, BOUNCED: 3, COMPLAINED: 4 };

/**
 * 配信通知（SES → SNS → Webhook、またはデモの不達シミュレーション）を反映する。
 * 状態は後退させない（不達のあとに配信済み通知が来ても不達のまま）。
 * ハードバウンス・苦情の宛先は User.emailStatus に記録し、以後の送信を停止する。
 */
export async function applyDeliveryEvent(ev: DeliveryEvent): Promise<boolean> {
  const log = await prisma.mailLog.findUnique({ where: { providerMessageId: ev.providerMessageId } });
  if (!log) return false;
  if (ev.type === "DELAYED") {
    await prisma.mailLog.update({ where: { id: log.id }, data: { statusDetail: ev.detail ?? "配信遅延", statusAt: new Date() } });
    return true;
  }
  if ((RANK[ev.type] ?? 0) >= (RANK[log.status] ?? 0)) {
    await prisma.mailLog.update({
      where: { id: log.id },
      data: { status: ev.type, statusDetail: ev.detail ?? null, statusAt: new Date() },
    });
  }
  const markUser = ev.type === "COMPLAINED" || (ev.type === "BOUNCED" && ev.permanent);
  if (markUser) {
    const emails = (ev.recipients?.length ? ev.recipients : [log.toEmail]).map((e) => e.toLowerCase());
    await prisma.user.updateMany({
      where: { email: { in: emails } },
      data: { emailStatus: ev.type, emailStatusDetail: ev.detail ?? null, emailStatusAt: new Date() },
    });
  }
  return true;
}

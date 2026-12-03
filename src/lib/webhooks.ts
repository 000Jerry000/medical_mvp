/**
 * 外部 Webhook の署名検証（純粋関数・単体テスト対象）。
 *
 * - Stripe: Stripe-Signature ヘッダー（t=<unix秒>,v1=<HMAC-SHA256(secret, "t.body")>）
 *   SDK を使わずに検証できるため、決済連携の導入時もライブラリ追加は不要。
 * - Amazon SNS: 証明書（SigningCertURL）による RSA 署名。証明書の取得元は *.amazonaws.com に限定する。
 */
import { createHmac, createVerify } from "node:crypto";
import { safeEqual } from "./tokens";

export const STRIPE_TOLERANCE_SEC = 300;

export function signStripePayload(payload: string, secret: string, timestamp: number): string {
  const sig = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

export function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const v1 = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || v1.length === 0) return false;
  if (Math.abs(nowSec - t) > STRIPE_TOLERANCE_SEC) return false; // リプレイ攻撃対策
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex");
  return v1.some((v) => safeEqual(v, expected));
}

// ---------------------------------------------------------------------------
// Amazon SNS
// ---------------------------------------------------------------------------

export type SnsMessage = {
  Type: "Notification" | "SubscriptionConfirmation" | "UnsubscribeConfirmation";
  MessageId: string;
  TopicArn: string;
  Subject?: string;
  Message: string;
  Timestamp: string;
  SignatureVersion: "1" | "2";
  Signature: string;
  SigningCertURL: string;
  SubscribeURL?: string;
  Token?: string;
};

export function isTrustedSnsUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(u.hostname);
  } catch {
    return false;
  }
}

/** SNS が署名する文字列（AWS ドキュメントの規定順） */
export function snsStringToSign(m: SnsMessage): string {
  const keys =
    m.Type === "Notification"
      ? (["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"] as const)
      : (["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"] as const);
  return keys
    .filter((k) => m[k] !== undefined && m[k] !== null)
    .map((k) => `${k}\n${m[k]}\n`)
    .join("");
}

export async function verifySnsMessage(m: SnsMessage, fetchCert: (url: string) => Promise<string>): Promise<boolean> {
  if (!m || typeof m.Signature !== "string" || !isTrustedSnsUrl(m.SigningCertURL)) return false;
  const algo = m.SignatureVersion === "2" ? "RSA-SHA256" : m.SignatureVersion === "1" ? "RSA-SHA1" : null;
  if (!algo) return false;
  try {
    const cert = await fetchCert(m.SigningCertURL);
    return createVerify(algo).update(snsStringToSign(m), "utf8").verify(cert, m.Signature, "base64");
  } catch {
    return false;
  }
}

/**
 * SES のイベント通知（設定セット経由の eventType 形式と、ID 通知の notificationType 形式の両方）を
 * 配信イベントに変換する。
 */
export type SesEvent = {
  messageId: string;
  type: "DELIVERED" | "BOUNCED" | "COMPLAINED" | "DELAYED";
  permanent: boolean;
  recipients: string[];
  detail?: string;
};

export function parseSesNotification(message: string): SesEvent | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(message);
  } catch {
    return null;
  }
  const kind = String(j.eventType ?? j.notificationType ?? "");
  const mail = j.mail as { messageId?: string; destination?: string[] } | undefined;
  if (!mail?.messageId) return null;
  if (kind === "Delivery") {
    return { messageId: mail.messageId, type: "DELIVERED", permanent: false, recipients: mail.destination ?? [] };
  }
  if (kind === "Bounce") {
    const b = j.bounce as { bounceType?: string; bounceSubType?: string; bouncedRecipients?: { emailAddress: string; diagnosticCode?: string }[] };
    const recips = b?.bouncedRecipients ?? [];
    return {
      messageId: mail.messageId,
      type: "BOUNCED",
      permanent: b?.bounceType === "Permanent",
      recipients: recips.map((r) => r.emailAddress),
      detail: [b?.bounceType, b?.bounceSubType, recips[0]?.diagnosticCode].filter(Boolean).join(" / ").slice(0, 500),
    };
  }
  if (kind === "Complaint") {
    const c = j.complaint as { complainedRecipients?: { emailAddress: string }[]; complaintFeedbackType?: string };
    return {
      messageId: mail.messageId,
      type: "COMPLAINED",
      permanent: true,
      recipients: (c?.complainedRecipients ?? []).map((r) => r.emailAddress),
      detail: c?.complaintFeedbackType ?? "complaint",
    };
  }
  if (kind === "DeliveryDelay") {
    const d = j.deliveryDelay as { delayType?: string } | undefined;
    return { messageId: mail.messageId, type: "DELAYED", permanent: false, recipients: mail.destination ?? [], detail: `配信遅延（${d?.delayType ?? "unknown"}）` };
  }
  return null;
}

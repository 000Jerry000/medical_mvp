import { parseSesNotification, verifySnsMessage, isTrustedSnsUrl, type SnsMessage } from "@/lib/webhooks";
import { applyDeliveryEvent } from "@/server/mail/send";

/**
 * POST /api/webhooks/ses — Amazon SES の配信・不達・苦情通知（SES 設定セット → SNS → HTTPS）。
 * SNS の署名を検証し、SES_SNS_TOPIC_ARN と一致するトピックのみ受け付ける。
 */
const certCache = new Map<string, string>();
async function fetchCert(url: string) {
  const hit = certCache.get(url);
  if (hit) return hit;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`cert fetch failed ${res.status}`);
  const pem = await res.text();
  certCache.set(url, pem);
  return pem;
}

export async function POST(req: Request) {
  const topic = process.env.SES_SNS_TOPIC_ARN;
  if (!topic) return new Response("Not Found", { status: 404 });
  let msg: SnsMessage;
  try {
    msg = JSON.parse(await req.text());
  } catch {
    return new Response("Bad Request", { status: 400 });
  }
  if (msg.TopicArn !== topic || !(await verifySnsMessage(msg, fetchCert))) return new Response("Forbidden", { status: 403 });

  if (msg.Type === "SubscriptionConfirmation") {
    if (msg.SubscribeURL && isTrustedSnsUrl(msg.SubscribeURL)) await fetch(msg.SubscribeURL);
    return Response.json({ confirmed: true });
  }
  if (msg.Type !== "Notification") return Response.json({ ok: true });

  const ev = parseSesNotification(msg.Message);
  if (!ev) return Response.json({ ignored: true });
  const matched = await applyDeliveryEvent({ providerMessageId: ev.messageId, type: ev.type, permanent: ev.permanent, detail: ev.detail, recipients: ev.recipients });
  return Response.json({ ok: true, matched });
}

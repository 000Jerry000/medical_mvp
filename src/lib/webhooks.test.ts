import { describe, expect, it } from "vitest";
import { createSign, generateKeyPairSync } from "node:crypto";
import { isTrustedSnsUrl, parseSesNotification, signStripePayload, snsStringToSign, verifySnsMessage, verifyStripeSignature, type SnsMessage } from "./webhooks";
import { examMail, redact, REDACTED_URL } from "../server/mail/templates";

describe("Stripe Webhook 署名検証", () => {
  const secret = "whsec_test_secret";
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const now = 1_800_000_000;

  it("正しい署名を受け付ける", () => {
    expect(verifyStripeSignature(body, signStripePayload(body, secret, now), secret, now)).toBe(true);
  });
  it("改ざん・別の鍵・期限切れ（5分超）・ヘッダーなしを拒否する", () => {
    const h = signStripePayload(body, secret, now);
    expect(verifyStripeSignature(body.replace("evt_1", "evt_2"), h, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, signStripePayload(body, "whsec_other", now), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, h, secret, now + 301)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, "t=abc,v1=zzz", secret, now)).toBe(false);
  });
});

describe("Amazon SNS 署名検証", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const base: SnsMessage = {
    Type: "Notification",
    MessageId: "m-1",
    TopicArn: "arn:aws:sns:ap-northeast-1:123456789012:ses-events",
    Message: JSON.stringify({ eventType: "Delivery", mail: { messageId: "ses-1", destination: ["a@example.jp"] } }),
    Timestamp: "2027-04-01T00:00:00.000Z",
    SignatureVersion: "2",
    Signature: "",
    SigningCertURL: "https://sns.ap-northeast-1.amazonaws.com/SimpleNotificationService-abc.pem",
  };
  const sign = (m: SnsMessage) => ({ ...m, Signature: createSign("RSA-SHA256").update(snsStringToSign(m)).sign(privateKey, "base64") });

  it("正しい署名を受け付ける", async () => {
    expect(await verifySnsMessage(sign(base), async () => pem)).toBe(true);
  });
  it("本文の改ざん・信頼できない証明書 URL を拒否する", async () => {
    const signed = sign(base);
    expect(await verifySnsMessage({ ...signed, Message: "{}" }, async () => pem)).toBe(false);
    expect(await verifySnsMessage({ ...signed, SigningCertURL: "https://evil.example.com/cert.pem" }, async () => pem)).toBe(false);
    expect(isTrustedSnsUrl("http://sns.ap-northeast-1.amazonaws.com/x.pem")).toBe(false);
    expect(isTrustedSnsUrl("https://sns.ap-northeast-1.amazonaws.com.evil.com/x.pem")).toBe(false);
  });
});

describe("SES 通知の解釈", () => {
  it("ハードバウンスを不達として扱う", () => {
    const ev = parseSesNotification(
      JSON.stringify({
        eventType: "Bounce",
        mail: { messageId: "ses-9", destination: ["typo@example.jp"] },
        bounce: { bounceType: "Permanent", bounceSubType: "General", bouncedRecipients: [{ emailAddress: "typo@example.jp", diagnosticCode: "smtp; 550 5.1.1 user unknown" }] },
      }),
    );
    expect(ev).toMatchObject({ messageId: "ses-9", type: "BOUNCED", permanent: true, recipients: ["typo@example.jp"] });
    expect(ev?.detail).toContain("550 5.1.1");
  });
  it("ソフトバウンス・苦情・旧形式（notificationType）", () => {
    expect(parseSesNotification(JSON.stringify({ notificationType: "Bounce", mail: { messageId: "x" }, bounce: { bounceType: "Transient", bouncedRecipients: [] } }))?.permanent).toBe(false);
    expect(parseSesNotification(JSON.stringify({ eventType: "Complaint", mail: { messageId: "y" }, complaint: { complainedRecipients: [{ emailAddress: "a@b.jp" }] } }))?.type).toBe("COMPLAINED");
    expect(parseSesNotification("not json")).toBeNull();
    expect(parseSesNotification(JSON.stringify({ eventType: "Open", mail: { messageId: "z" } }))).toBeNull();
  });
});

describe("メール本文の記録（URL の伏せ字化）", () => {
  it("送信本文には URL が入り、記録本文には入らない", () => {
    const token = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd";
    const url = `https://sc.example.jp/t/${token}`;
    const m = examMail({
      kind: "INVITATION",
      employeeName: "山田 太郎",
      companyName: "株式会社テスト",
      campaignName: "2027年度",
      startsAt: "2027/04/01",
      endsAt: "2027/04/30",
      deadline: "2027/04/30 23:59",
      url,
      resendUrl: "https://sc.example.jp/resend",
      implementer: "山田 誠（医師）",
      submitted: false,
    });
    expect(m.text).toContain(url);
    expect(m.text).toContain("自動的に無効");
    const logged = redact(m.text, [url, token]);
    expect(logged).not.toContain(token);
    expect(logged).toContain(REDACTED_URL);
    expect(logged).toContain("https://sc.example.jp/resend");
  });
});

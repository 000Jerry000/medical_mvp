import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type OutgoingMail = { to: string; toName: string; subject: string; text: string };
export type SendResult = { messageId: string; simulatedBounce?: string };

export interface MailDriver {
  name: "log" | "ses";
  send(mail: OutgoingMail): Promise<SendResult>;
}

/**
 * 開発・デモ用: 実際には送信しない。
 * - 宛先ドメインが ".invalid"（RFC 2606 の予約 TLD）の場合は不達をシミュレートする
 * - MAIL_OUTBOX_DIR を設定すると、URL を含む本文をファイルに書き出す（E2E テスト・動作確認用）
 */
const logDriver: MailDriver = {
  name: "log",
  async send(mail) {
    const messageId = `log-${randomUUID()}`;
    const dir = process.env.MAIL_OUTBOX_DIR;
    if (dir) {
      await fs.mkdir(dir, { recursive: true });
      const file = path.join(dir, `${Date.now()}-${mail.to.replace(/[^a-zA-Z0-9@._-]/g, "_")}.txt`);
      await fs.writeFile(file, `To: ${mail.toName} <${mail.to}>\nSubject: ${mail.subject}\nMessage-Id: ${messageId}\n\n${mail.text}\n`);
    } else if (process.env.NODE_ENV !== "production") {
      console.info(`[mail:log] to=${mail.to} subject=${mail.subject}\n${mail.text}\n`);
    }
    const simulatedBounce = /\.invalid$/i.test(mail.to) ? "550 5.1.1 Recipient address rejected: User unknown（デモ環境の不達シミュレーション）" : undefined;
    return { messageId, simulatedBounce };
  },
};

/**
 * 本番用: Amazon SES（東京リージョン）。
 * 配信・不達・苦情の通知は「設定セット → SNS → /api/webhooks/ses」で受け取る。
 * 認証情報は IAM ロール（ECS タスクロール等）または環境変数から SDK が取得する。
 */
const sesDriver: MailDriver = {
  name: "ses",
  async send(mail) {
    const { SESv2Client, SendEmailCommand } = await import("@aws-sdk/client-sesv2");
    const client = (globalThis as { __ses?: InstanceType<typeof SESv2Client> }).__ses ?? new SESv2Client({ region: process.env.SES_REGION ?? "ap-northeast-1" });
    (globalThis as { __ses?: unknown }).__ses = client;
    const from = process.env.MAIL_FROM;
    if (!from) throw new Error("MAIL_FROM is not set");
    const res = await client.send(
      new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [mail.to] },
        ConfigurationSetName: process.env.SES_CONFIGURATION_SET || undefined,
        Content: {
          Simple: {
            Subject: { Data: mail.subject, Charset: "UTF-8" },
            Body: { Text: { Data: mail.text, Charset: "UTF-8" } },
          },
        },
      }),
    );
    if (!res.MessageId) throw new Error("SES did not return MessageId");
    return { messageId: res.MessageId };
  },
};

export function getMailDriver(): MailDriver {
  return process.env.MAIL_DRIVER === "ses" ? sesDriver : logDriver;
}

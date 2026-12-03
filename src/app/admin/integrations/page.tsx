import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Notice, PageHeader, Table, fmtDateTime } from "@/components/ui";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { getBaseUrl } from "@/server/base-url";
import { issueApiKey, revokeApiKey } from "../actions";

export const metadata: Metadata = { title: "外部連携" };

const ENDPOINTS = [
  ["GET", "/api/v1/companies", "契約企業の一覧（契約状態・人数枠の使用状況）"],
  ["POST", "/api/v1/companies", "契約企業の発行（担当者アカウント発行・設定メール送信まで）"],
  ["GET", "/api/v1/companies/{id}", "企業・契約・実施回（受検者数の集計のみ）"],
  ["PATCH", "/api/v1/companies/{id}/contract", "契約状態・プラン・人数枠の変更"],
  ["POST", "/api/v1/companies/{id}/employees", "受検者の一括登録（人数枠チェック付き）"],
  ["POST", "/api/v1/companies/{id}/campaigns", "実施回の作成（案内メールの即時送信も可）"],
  ["POST", "/api/v1/jobs/dispatch", "定期ジョブ: 開始日を迎えた実施回の案内メール送信"],
];

export default async function IntegrationsPage() {
  await requireRole("SYSTEM_ADMIN");
  const [keys, events, base] = await Promise.all([
    prisma.apiKey.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.externalEvent.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    getBaseUrl(),
  ]);
  const config = [
    { name: "メール送信", ok: process.env.MAIL_DRIVER === "ses", value: process.env.MAIL_DRIVER === "ses" ? `Amazon SES（${process.env.SES_REGION ?? "ap-northeast-1"}）` : "ログのみ（MAIL_DRIVER=log）" },
    { name: "不達通知の受信（SES → SNS）", ok: !!process.env.SES_SNS_TOPIC_ARN, value: process.env.SES_SNS_TOPIC_ARN ? `${base}/api/webhooks/ses` : "未設定（SES_SNS_TOPIC_ARN）" },
    { name: "決済 Webhook（Stripe）", ok: !!process.env.STRIPE_WEBHOOK_SECRET, value: process.env.STRIPE_WEBHOOK_SECRET ? `${base}/api/webhooks/stripe` : "無効（初期リリースは請求書払い）" },
    { name: "メール内 URL のベース", ok: !!process.env.APP_BASE_URL, value: process.env.APP_BASE_URL ?? `${base}（APP_BASE_URL 未設定のためリクエストから推定）` },
  ];

  return (
    <>
      <PageHeader title="外部連携" description="決済サービス・基幹システム・定期ジョブから、契約企業の発行や受検者登録を自動化するための設定です。" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="連携設定の状態">
          <ul className="space-y-2 text-sm">
            {config.map((c) => (
              <li key={c.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2">
                <span className="font-semibold">{c.name}</span>
                <span className="flex items-center gap-2">
                  <span className="break-all font-mono text-[11px] text-gray-600">{c.value}</span>
                  <Badge tone={c.ok ? "brand" : "gray"}>{c.ok ? "有効" : "未設定"}</Badge>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-500">設定は環境変数で行います（README「環境変数」参照）。</p>
        </Card>

        <Card title="API キー">
          <ActionForm action={issueApiKey} submitLabel="発行する" className="flex flex-wrap items-end gap-3">
            <Field label="用途">
              <input name="name" required placeholder="例: 定期ジョブ / 基幹システム" className={`${inputClass} min-w-56`} />
            </Field>
          </ActionForm>
          <div className="mt-4">
            <Table>
              <thead>
                <tr>
                  <th>用途</th>
                  <th>キー</th>
                  <th>最終利用</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td className="font-mono text-xs">{k.prefix}…</td>
                    <td className="text-xs">{fmtDateTime(k.lastUsedAt)}</td>
                    <td>
                      {k.revokedAt ? (
                        <Badge tone="gray">失効</Badge>
                      ) : (
                        <form action={revokeApiKey.bind(null, k.id)}>
                          <button className="text-xs text-alert-700 underline">失効させる</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      </div>

      <Card title="REST API（/api/v1）" className="mt-6">
        <Notice tone="lock">
          認証: <code>Authorization: Bearer sck_…</code>。POST には <code>Idempotency-Key</code> ヘッダーを付けると再送しても二重処理されません。
          ストレスチェックの回答・個人結果・高ストレス該当有無は、API では一切返しません。
        </Notice>
        <div className="mt-4">
          <Table>
            <thead>
              <tr>
                <th>メソッド</th>
                <th>パス</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map(([m, p, d]) => (
                <tr key={`${m}${p}`}>
                  <td>
                    <Badge tone={m === "GET" ? "gray" : "blue"}>{m}</Badge>
                  </td>
                  <td className="font-mono text-xs">{p}</td>
                  <td className="text-sm">{d}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>

      <Card title="受信イベント（決済 Webhook・API 冪等キー、直近 20 件）" className="mt-6">
        {events.length === 0 ? (
          <p className="text-sm text-gray-500">受信したイベントはありません。</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>受信日時</th>
                <th>送信元</th>
                <th>種類</th>
                <th>状態</th>
                <th>結果</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="text-xs">{fmtDateTime(e.createdAt)}</td>
                  <td className="font-mono text-xs">{e.source.startsWith("api:") ? "api" : e.source}</td>
                  <td className="font-mono text-xs">{e.type}</td>
                  <td>
                    <Badge tone={e.status === "PROCESSED" ? "brand" : e.status === "FAILED" ? "alert" : "gray"}>{e.status}</Badge>
                  </td>
                  <td className="max-w-md truncate font-mono text-[11px] text-gray-500">{e.error ?? e.result}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

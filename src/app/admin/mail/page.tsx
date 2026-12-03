import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, Notice, PageHeader, Stat, fmtDateTime } from "@/components/ui";
import { MAIL_ERROR_STATUSES, MAIL_KIND_LABEL, MAIL_STATUS_LABEL, MAIL_TRIGGER_LABEL } from "@/lib/constants";

export const metadata: Metadata = { title: "送信メール" };

const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000);

export default async function MailPage({ searchParams }: PageProps<"/admin/mail">) {
  await requireRole("SYSTEM_ADMIN");
  const { filter } = await searchParams;
  const errorsOnly = filter === "errors";
  const [mails, counts] = await Promise.all([
    prisma.mailLog.findMany({ where: errorsOnly ? { status: { in: MAIL_ERROR_STATUSES } } : {}, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.mailLog.groupBy({ by: ["status"], _count: true, where: { createdAt: { gte: daysAgo(30) } } }),
  ]);
  const companies = new Map((await prisma.company.findMany()).map((c) => [c.id, c.name]));
  const n = (s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((a, c) => a + c._count, 0);
  const driver = process.env.MAIL_DRIVER === "ses" ? "Amazon SES" : "ログのみ（実送信なし）";

  return (
    <>
      <PageHeader
        title="送信メール"
        description="受検案内・リマインド・再送信・アカウント設定メールの送信記録と配信状況（直近 100 件）。"
        actions={
          <>
            <Link href="/admin/mail" className={`rounded-lg px-3 py-2 text-sm ring-1 ${!errorsOnly ? "bg-brand-600 text-white ring-brand-600" : "ring-gray-300"}`}>
              すべて
            </Link>
            <Link href="/admin/mail?filter=errors" className={`rounded-lg px-3 py-2 text-sm ring-1 ${errorsOnly ? "bg-alert-600 text-white ring-alert-600" : "ring-gray-300"}`}>
              不達・エラーのみ
            </Link>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="送信方式" value={<span className="text-base">{driver}</span>} />
        <Stat label="送信（30日）" value={n(["SENT", "DELIVERED", "BOUNCED", "COMPLAINED"])} />
        <Stat label="配信済（30日）" value={n(["DELIVERED"])} tone="brand" />
        <Stat label="不達・エラー（30日）" value={n(MAIL_ERROR_STATUSES)} tone={n(MAIL_ERROR_STATUSES) ? "alert" : "default"} />
      </div>
      <div className="mb-4">
        <Notice tone="lock">本文中の個人専用URL・パスワード設定URLは伏せ字で記録しています。運営管理者も含め、URL を画面から取得することはできません。</Notice>
      </div>
      {mails.length === 0 ? (
        <Empty>該当するメールはありません。</Empty>
      ) : (
        <div className="space-y-3">
          {mails.map((m) => {
            const error = MAIL_ERROR_STATUSES.includes(m.status);
            return (
              <Card key={m.id}>
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                    <Badge tone={error ? "alert" : m.status === "DELIVERED" ? "brand" : "gray"}>{MAIL_STATUS_LABEL[m.status] ?? m.status}</Badge>
                    <Badge tone={m.kind === "REMINDER" ? "amber" : "blue"}>{MAIL_KIND_LABEL[m.kind] ?? m.kind}</Badge>
                    <span className="font-semibold">{m.subject}</span>
                    <span className="text-xs text-gray-500">
                      → {m.toName}（{m.toEmail}）・{m.companyId ? companies.get(m.companyId) : "—"}・{fmtDateTime(m.createdAt)}・{MAIL_TRIGGER_LABEL[m.trigger] ?? m.trigger}
                    </span>
                  </summary>
                  {error && m.statusDetail && <p className="mt-2 rounded-lg bg-alert-50 px-3 py-2 text-xs text-alert-700">{m.statusDetail}</p>}
                  <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-sans text-sm text-gray-700">{m.body}</pre>
                  <p className="mt-2 font-mono text-[11px] text-gray-400">
                    {m.provider ?? "—"} / {m.providerMessageId ?? "—"} / 状態更新 {fmtDateTime(m.statusAt)}
                  </p>
                </details>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

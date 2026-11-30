import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, PageHeader, fmtDateTime } from "@/components/ui";

export const metadata: Metadata = { title: "送信メール" };

const KIND: Record<string, string> = { REMINDER: "受検リマインド", INVITATION: "アカウント案内", INTERVIEW_GUIDE: "面接指導の案内" };

export default async function MailPage() {
  await requireRole("SYSTEM_ADMIN");
  const mails = await prisma.mailLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  const companies = new Map((await prisma.company.findMany()).map((c) => [c.id, c.name]));

  return (
    <>
      <PageHeader title="送信メール" description="デモ環境ではメールを実際には送信せず、ここに記録します（本番は Amazon SES 等で送信）。直近 100 件。" />
      {mails.length === 0 ? (
        <Empty>送信されたメールはありません。</Empty>
      ) : (
        <div className="space-y-3">
          {mails.map((m) => (
            <Card key={m.id}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                  <Badge tone={m.kind === "REMINDER" ? "amber" : "blue"}>{KIND[m.kind] ?? m.kind}</Badge>
                  <span className="font-semibold">{m.subject}</span>
                  <span className="text-xs text-gray-500">
                    → {m.toName}（{m.toEmail}）・{companies.get(m.companyId)}・{fmtDateTime(m.createdAt)}
                  </span>
                </summary>
                <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-sans text-sm text-gray-700">{m.body}</pre>
              </details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

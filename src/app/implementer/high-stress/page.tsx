import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, PageHeader, Table, fmtDate } from "@/components/ui";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUS, type FollowUpStatus } from "@/lib/constants";

export const metadata: Metadata = { title: "高ストレス者" };

const TONE: Partial<Record<FollowUpStatus, "alert" | "amber" | "blue" | "brand" | "gray">> = {
  TO_RECOMMEND: "alert",
  RECOMMENDED: "amber",
  APPLIED: "blue",
  SCHEDULED: "blue",
  COMPLETED: "brand",
  DECLINED: "gray",
};

export default async function HighStressPage() {
  const user = await requireRole("IMPLEMENTER");
  const rows = await prisma.response.findMany({
    where: { companyId: { in: user.companyIds }, isHighStress: true },
    include: { company: true, campaign: true, employee: { include: { user: true, department: true } } },
    orderBy: [{ submittedAt: "desc" }],
  });
  const order = (s: string) => FOLLOW_UP_STATUS.indexOf(s as FollowUpStatus);
  rows.sort((a, b) => order(a.followUpStatus) - order(b.followUpStatus));
  const counts = FOLLOW_UP_STATUS.filter((s) => s !== "NONE").map((s) => ({ s, n: rows.filter((r) => r.followUpStatus === s).length }));

  return (
    <>
      <PageHeader title="高ストレス者リスト" description="担当事業場の高ストレス者と、面接指導の勧奨・対応状況です。この一覧は実施者のみ閲覧できます。" />
      <div className="mb-4 flex flex-wrap gap-2">
        {counts.map(({ s, n }) => (
          <Badge key={s} tone={TONE[s]}>
            {FOLLOW_UP_LABEL[s]} {n}名
          </Badge>
        ))}
      </div>
      <Card>
        {rows.length === 0 ? (
          <Empty>高ストレス者はいません。</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>事業場</th>
                <th>氏名</th>
                <th>部署</th>
                <th>受検日</th>
                <th>対応状況</th>
                <th>事業者提供</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="text-xs">{r.company.name}</td>
                  <td className="font-medium">{r.employee.user.name}</td>
                  <td className="text-xs">{r.employee.department?.name ?? "—"}</td>
                  <td className="text-xs tabular-nums">{fmtDate(r.submittedAt)}</td>
                  <td>
                    <Badge tone={TONE[r.followUpStatus as FollowUpStatus]}>{FOLLOW_UP_LABEL[r.followUpStatus as FollowUpStatus]}</Badge>
                  </td>
                  <td className="text-xs">{r.interviewRequested ? "申出によりみなし同意" : r.consentToShare ? "同意あり" : "同意なし"}</td>
                  <td className="text-right">
                    <Link href={`/implementer/responses/${r.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                      対応する
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

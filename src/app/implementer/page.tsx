import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, PageHeader, ProgressBar, Stat, buttonClass, fmtDate, pct } from "@/components/ui";
import { CAMPAIGN_STATUS_LABEL, QUESTIONNAIRE_LABEL } from "@/lib/constants";

export const metadata: Metadata = { title: "実施者ダッシュボード" };

export default async function ImplementerHome() {
  const user = await requireRole("IMPLEMENTER");
  const companies = await prisma.company.findMany({
    where: { id: { in: user.companyIds } },
    orderBy: { name: "asc" },
    include: {
      _count: { select: { employees: true } },
      campaigns: { orderBy: { startsAt: "desc" }, take: 1 },
    },
  });
  const stats = await Promise.all(
    companies.map(async (c) => {
      const camp = c.campaigns[0];
      if (!camp) return null;
      const [submitted, high, pending, applied] = await Promise.all([
        prisma.response.count({ where: { campaignId: camp.id, status: "SUBMITTED" } }),
        prisma.response.count({ where: { campaignId: camp.id, isHighStress: true } }),
        prisma.response.count({ where: { campaignId: camp.id, followUpStatus: "TO_RECOMMEND" } }),
        prisma.response.count({ where: { campaignId: camp.id, followUpStatus: { in: ["APPLIED"] } } }),
      ]);
      return { submitted, high, pending, applied };
    }),
  );
  const total = { submitted: 0, high: 0, pending: 0, applied: 0 };
  for (const s of stats) {
    if (!s) continue;
    total.submitted += s.submitted;
    total.high += s.high;
    total.pending += s.pending;
    total.applied += s.applied;
  }

  return (
    <>
      <PageHeader title={`${user.name} 先生`} description={`${user.organization ?? ""}　担当事業場 ${companies.length} 件`} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="受検済（担当全体）" value={`${total.submitted}名`} />
        <Stat label="高ストレス者" value={`${total.high}名`} tone="alert" sub={pct(total.high, total.submitted)} />
        <Stat label="面接指導 勧奨待ち" value={`${total.pending}名`} tone="alert" sub="結果確認・勧奨が必要" />
        <Stat label="本人申出（日程未調整）" value={`${total.applied}名`} tone="brand" />
      </div>

      {total.pending + total.applied > 0 && (
        <div className="mb-6">
          <Link href="/implementer/high-stress" className={buttonClass("primary")}>
            高ストレス者の対応状況を確認する →
          </Link>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {companies.length === 0 && <Empty>担当事業場がありません。</Empty>}
        {companies.map((c, i) => {
          const camp = c.campaigns[0];
          const s = stats[i];
          return (
            <Card key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{c.name}</h2>
                  <p className="text-xs text-gray-500">従業員 {c._count.employees}名</p>
                </div>
                {camp && <Badge tone={camp.status === "OPEN" ? "brand" : "gray"}>{CAMPAIGN_STATUS_LABEL[camp.status]}</Badge>}
              </div>
              {camp && s ? (
                <>
                  <p className="mt-3 text-sm">
                    {camp.name}
                    <span className="block text-xs text-gray-500">
                      {QUESTIONNAIRE_LABEL[camp.questionnaire]}・{fmtDate(camp.startsAt)}〜{fmtDate(camp.endsAt)}
                    </span>
                  </p>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-gray-600">
                      <span>受検率</span>
                      <span>
                        {s.submitted} / {c._count.employees}名（{pct(s.submitted, c._count.employees)}）
                      </span>
                    </div>
                    <ProgressBar value={s.submitted} max={c._count.employees} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <Badge tone="alert">高ストレス {s.high}名</Badge>
                    {s.pending > 0 && <Badge tone="amber">勧奨待ち {s.pending}名</Badge>}
                    {s.applied > 0 && <Badge tone="blue">申出あり {s.applied}名</Badge>}
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-gray-500">実施回がありません</p>
              )}
              <div className="mt-4 flex gap-2">
                <Link href={`/implementer/companies/${c.id}`} className={buttonClass("primary")}>
                  受検結果一覧
                </Link>
                <Link href={`/implementer/companies/${c.id}/analysis`} className={buttonClass()}>
                  集団分析
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

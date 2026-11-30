import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, PageHeader, ProgressBar, buttonClass, daysUntil, fmtDate, pct } from "@/components/ui";
import { CAMPAIGN_STATUS_LABEL, PARTNER_KIND_LABEL } from "@/lib/constants";

export const metadata: Metadata = { title: "担当企業" };

export default async function StaffHome() {
  const user = await requireRole("STAFF");
  const companies = await prisma.company.findMany({
    where: { id: { in: user.companyIds } },
    orderBy: { name: "asc" },
    include: { partner: true, _count: { select: { employees: true } }, campaigns: { orderBy: { startsAt: "desc" }, take: 1 } },
  });
  const submitted = await Promise.all(
    companies.map((c) => (c.campaigns[0] ? prisma.response.count({ where: { campaignId: c.campaigns[0].id, status: "SUBMITTED" } }) : 0)),
  );

  return (
    <>
      <PageHeader title="担当企業" description={`${user.organization ?? ""}　実施事務従事者として、受検状況の管理と集団分析の閲覧ができます。`} />
      <div className="grid gap-4 md:grid-cols-2">
        {companies.length === 0 && <Empty>担当企業がありません。</Empty>}
        {companies.map((c, i) => {
          const camp = c.campaigns[0];
          const days = camp ? daysUntil(camp.endsAt) : 0;
          return (
            <Card key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{c.name}</h2>
                  <p className="text-xs text-gray-500">{c.partner ? `${c.partner.name}（${PARTNER_KIND_LABEL[c.partner.kind]}）` : "直接契約"}</p>
                </div>
                {camp && <Badge tone={camp.status === "OPEN" ? "brand" : "gray"}>{CAMPAIGN_STATUS_LABEL[camp.status]}</Badge>}
              </div>
              {camp && (
                <>
                  <p className="mt-3 text-sm">
                    {camp.name}
                    <span className="block text-xs text-gray-500">
                      {fmtDate(camp.startsAt)}〜{fmtDate(camp.endsAt)}
                      {camp.status === "OPEN" && days >= 0 && <span className="ml-1 font-semibold text-amber-700">（締切まで {days} 日）</span>}
                    </span>
                  </p>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-gray-600">
                      <span>受検率</span>
                      <span>
                        {submitted[i]} / {c._count.employees}名（{pct(submitted[i], c._count.employees)}）
                      </span>
                    </div>
                    <ProgressBar value={submitted[i]} max={c._count.employees} />
                  </div>
                </>
              )}
              <div className="mt-4 flex gap-2">
                <Link href={`/staff/companies/${c.id}`} className={buttonClass("primary")}>
                  受検状況
                </Link>
                <Link href={`/staff/companies/${c.id}/analysis`} className={buttonClass()}>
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

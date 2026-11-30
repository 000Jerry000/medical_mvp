import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleCompany, getCampaign } from "@/lib/data";
import { Badge, Card, Empty, PageHeader, Stat, Table, buttonClass, cx, fmtDate, pct } from "@/components/ui";
import { FOLLOW_UP_LABEL, QUESTIONNAIRE_LABEL, RESPONSE_STATUS_LABEL, type FollowUpStatus } from "@/lib/constants";

export const metadata: Metadata = { title: "受検結果一覧" };

const FILTERS = { all: "全員", high: "高ストレス者のみ", pending: "勧奨待ち", unsubmitted: "未受検・回答中" } as const;

export default async function ImplementerCompany({ params, searchParams }: PageProps<"/implementer/companies/[id]">) {
  const user = await requireRole("IMPLEMENTER");
  const { id } = await params;
  const sp = await searchParams;
  const company = await getAccessibleCompany(user, id);
  const campaign = await getCampaign(id);
  const filter = (typeof sp.filter === "string" && sp.filter in FILTERS ? sp.filter : "all") as keyof typeof FILTERS;

  const employees = await prisma.employee.findMany({
    where: { companyId: id },
    orderBy: [{ department: { name: "asc" } }, { employeeNo: "asc" }],
    include: {
      user: true,
      department: true,
      responses: campaign ? { where: { campaignId: campaign.id } } : false,
    },
  });
  const rows = employees.map((e) => ({ e, r: e.responses?.[0] }));
  const submitted = rows.filter((x) => x.r?.status === "SUBMITTED");
  const high = submitted.filter((x) => x.r?.isHighStress);
  const filtered = rows.filter(({ r }) => {
    if (filter === "high") return r?.isHighStress;
    if (filter === "pending") return r?.followUpStatus === "TO_RECOMMEND" || r?.followUpStatus === "APPLIED";
    if (filter === "unsubmitted") return r?.status !== "SUBMITTED";
    return true;
  });

  return (
    <>
      <PageHeader
        back={{ href: "/implementer", label: "ダッシュボード" }}
        title={company.name}
        description={campaign ? `${campaign.name}（${QUESTIONNAIRE_LABEL[campaign.questionnaire]}）${fmtDate(campaign.startsAt)}〜${fmtDate(campaign.endsAt)}` : "実施回なし"}
        actions={
          <>
            <Link href={`/implementer/companies/${id}/analysis`} className={buttonClass()}>
              集団分析
            </Link>
            {campaign && (
              <a href={`/api/companies/${id}/results-csv?campaign=${campaign.id}`} className={buttonClass()}>
                個人結果CSV（実施者用）
              </a>
            )}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="対象者" value={`${rows.length}名`} />
        <Stat label="受検済" value={`${submitted.length}名`} sub={pct(submitted.length, rows.length)} tone="brand" />
        <Stat label="高ストレス者" value={`${high.length}名`} sub={pct(high.length, submitted.length)} tone="alert" />
        <Stat label="事業者提供の同意あり" value={`${submitted.filter((x) => x.r?.consentToShare || x.r?.interviewRequested).length}名`} />
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          {Object.entries(FILTERS).map(([k, label]) => (
            <Link
              key={k}
              href={k === "all" ? `/implementer/companies/${id}` : `/implementer/companies/${id}?filter=${k}`}
              className={cx("rounded-full px-3 py-1 text-xs ring-1", filter === k ? "bg-brand-600 font-semibold text-white ring-brand-600" : "ring-gray-300 hover:bg-brand-50")}
            >
              {label}
            </Link>
          ))}
        </div>
        {filtered.length === 0 ? (
          <Empty>該当者はいません。</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>社員番号</th>
                <th>氏名</th>
                <th>部署</th>
                <th>受検状況</th>
                <th>判定</th>
                <th>面接指導</th>
                <th>同意</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ e, r }) => (
                <tr key={e.id} className={r?.isHighStress ? "bg-alert-50/40" : ""}>
                  <td className="font-mono text-xs">{e.employeeNo}</td>
                  <td className="font-medium">{e.user.name}</td>
                  <td className="text-xs">{e.department?.name ?? "—"}</td>
                  <td>
                    <Badge tone={r?.status === "SUBMITTED" ? "brand" : r?.status === "IN_PROGRESS" ? "amber" : "gray"}>
                      {RESPONSE_STATUS_LABEL[r?.status ?? "NOT_STARTED"]}
                    </Badge>
                  </td>
                  <td>{r?.status === "SUBMITTED" ? r.isHighStress ? <Badge tone="alert">高ストレス</Badge> : <span className="text-xs text-gray-500">非該当</span> : "—"}</td>
                  <td className="text-xs">{r && r.followUpStatus !== "NONE" ? FOLLOW_UP_LABEL[r.followUpStatus as FollowUpStatus] : "—"}</td>
                  <td className="text-xs">{r?.interviewRequested ? "申出(みなし)" : r?.consentToShare ? "同意" : "—"}</td>
                  <td className="text-right">
                    {r?.status === "SUBMITTED" && (
                      <Link href={`/implementer/responses/${r.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                        詳細
                      </Link>
                    )}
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

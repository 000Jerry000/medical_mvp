import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Empty, PageHeader, ProgressBar, buttonClass, fmtDate } from "@/components/ui";
import { QUESTIONNAIRE_LABEL, RESPONSE_STATUS_LABEL } from "@/lib/constants";
import { totalItems } from "@/lib/stresscheck/questionnaires";

export const metadata: Metadata = { title: "ホーム" };

export default async function EmployeeHome() {
  const user = await requireRole("EMPLOYEE");
  const employee = await prisma.employee.findUniqueOrThrow({
    where: { userId: user.id },
    include: { company: true, department: true },
  });
  const campaigns = await prisma.campaign.findMany({
    where: { companyId: employee.companyId, status: { in: ["OPEN", "CLOSED"] } },
    orderBy: { startsAt: "desc" },
    include: { responses: { where: { employeeId: employee.id } } },
  });

  return (
    <>
      <PageHeader
        title={`${user.name} さん`}
        description={`${employee.company.name}${employee.department ? `　${employee.department.name}` : ""}`}
      />
      <div className="space-y-4">
        {campaigns.length === 0 && <Empty>現在実施中のストレスチェックはありません。</Empty>}
        {campaigns.map((c) => {
          const r = c.responses[0];
          const status = r?.status ?? "NOT_STARTED";
          const total = totalItems(c.questionnaire);
          const open = c.status === "OPEN";
          return (
            <Card key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold">{c.name}</h2>
                    <Badge tone={status === "SUBMITTED" ? "brand" : status === "IN_PROGRESS" ? "amber" : "gray"}>
                      {RESPONSE_STATUS_LABEL[status]}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    {QUESTIONNAIRE_LABEL[c.questionnaire]}・実施期間 {fmtDate(c.startsAt)} 〜 {fmtDate(c.endsAt)}
                  </p>
                </div>
                <div>
                  {status === "SUBMITTED" && r ? (
                    <Link href={`/employee/result/${r.id}`} className={buttonClass("primary")}>
                      結果を見る
                    </Link>
                  ) : open ? (
                    <Link href={`/employee/check/${c.id}`} className={buttonClass("primary")}>
                      {status === "IN_PROGRESS" ? "続きから回答する" : "受検をはじめる"}
                    </Link>
                  ) : (
                    <span className="text-sm text-gray-500">実施期間は終了しました</span>
                  )}
                </div>
              </div>
              {status === "IN_PROGRESS" && r && (
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-gray-600">
                    <span>回答の進み具合（途中保存済み）</span>
                    <span>
                      {r.progress} / {total} 問
                    </span>
                  </div>
                  <ProgressBar value={r.progress} max={total} />
                </div>
              )}
            </Card>
          );
        })}

        <Card title="ストレスチェックについて">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-700">
            <li>回答には約 10〜15 分かかります。途中で中断しても、回答内容は自動で保存されます。</li>
            <li>
              結果はあなた本人と実施者（医師・保健師等）のみが確認できます。
              <strong>あなたの同意なく会社に結果が提供されることはありません。</strong>
            </li>
            <li>結果により、医師による面接指導をお申し出いただける場合があります。</li>
          </ul>
        </Card>
      </div>
    </>
  );
}

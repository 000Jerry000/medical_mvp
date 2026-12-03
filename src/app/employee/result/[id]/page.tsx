import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { loadIndividualResult } from "@/lib/data";
import { prisma } from "@/lib/db";
import { PageHeader, fmtDateTime } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { ResultReport } from "@/components/result-report";
import { ConsentPanel } from "./consent-panel";

export const metadata: Metadata = { title: "個人結果" };

export default async function ResultPage({ params, searchParams }: PageProps<"/employee/result/[id]">) {
  const user = await requireRole("EMPLOYEE");
  const { id } = await params;
  const sp = await searchParams;
  const { response: r, result } = await loadIndividualResult(user, id);
  const implementer = await prisma.companyAssignment.findFirst({ where: { companyId: r.companyId, role: "IMPLEMENTER" }, include: { user: true } });
  const implementerName = implementer ? `${implementer.user.name}（${implementer.user.qualification}）` : "—";

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back={{ href: "/employee", label: "ホーム" }} title="ストレスチェックの結果" actions={<PdfButton path={`/employee/result/${id}`} />} />
      {sp.submitted && (
        <p className="no-print mb-4 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900 ring-1 ring-brand-200">
          ご回答ありがとうございました。結果は以下のとおりです。この結果はあなたと実施者のみが確認できます。
        </p>
      )}
      <ResultReport
        result={result}
        meta={{
          name: r.employee.user.name,
          employeeNo: r.employee.employeeNo,
          company: r.company.name,
          department: r.employee.department?.name ?? null,
          campaign: r.campaign.name,
          submittedAt: r.submittedAt,
          implementer: implementerName,
        }}
      />
      <div className="no-print mt-5">
        <ConsentPanel
          responseId={r.id}
          isHighStress={result.highStress.isHighStress}
          consent={r.consentToShare}
          consentAt={r.consentAt ? fmtDateTime(r.consentAt) : null}
          interviewRequested={r.interviewRequested}
          interviewRequestedAt={r.interviewRequestedAt ? fmtDateTime(r.interviewRequestedAt) : null}
        />
      </div>
    </div>
  );
}

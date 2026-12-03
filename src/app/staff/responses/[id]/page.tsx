import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { loadIndividualResult } from "@/lib/data";
import { prisma } from "@/lib/db";
import { Notice, PageHeader } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { ResultReport } from "@/components/result-report";

export const metadata: Metadata = { title: "個人結果（同意済）" };

export default async function StaffResult({ params }: PageProps<"/staff/responses/[id]">) {
  const user = await requireRole("STAFF");
  const { id } = await params;
  // policy により、本人同意がなければ 404
  const { response: r, result } = await loadIndividualResult(user, id);
  const implementer = await prisma.companyAssignment.findFirst({ where: { companyId: r.companyId, role: "IMPLEMENTER" }, include: { user: true } });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back={{ href: `/staff/companies/${r.companyId}`, label: "受検状況" }} title="個人結果（本人同意により提供）" actions={<PdfButton path={`/staff/responses/${id}`} />} />
      <div className="mb-4">
        <Notice tone="warn">
          この結果は本人の{r.interviewRequested ? "面接指導の申出（同意とみなされる）" : "同意"}に基づき提供されています。閲覧記録は監査ログに保存されます。
          結果を理由とした不利益な取扱いは禁止されています。
        </Notice>
      </div>
      <ResultReport
        result={result}
        meta={{
          name: r.employee.user.name,
          employeeNo: r.employee.employeeNo,
          company: r.company.name,
          department: r.employee.department?.name ?? null,
          campaign: r.campaign.name,
          submittedAt: r.submittedAt,
          implementer: implementer ? `${implementer.user.name}（${implementer.user.qualification}）` : "—",
        }}
      />
    </div>
  );
}

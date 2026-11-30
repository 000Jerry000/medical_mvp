import { notFound } from "next/navigation";
import type { CurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleCompany, getCampaign, loadMembers } from "@/lib/data";
import { canViewGroupAnalysis } from "@/lib/policy";
import { analyzeCompany } from "@/lib/stresscheck/analysis";
import type { ChartKind } from "@/lib/stresscheck/group";
import { GroupAnalysisView } from "./group-analysis";
import { Empty } from "./ui";

/** 実施者・実施事務従事者の共通「集団分析」ページ本体 */
export async function AnalysisPage({
  user,
  companyId,
  searchParams,
  basePath,
}: {
  user: CurrentUser;
  companyId: string;
  searchParams: Record<string, string | string[] | undefined>;
  basePath: string;
}) {
  const company = await getAccessibleCompany(user, companyId);
  if (!canViewGroupAnalysis(user, companyId)) notFound();
  const campaign = await getCampaign(companyId, typeof searchParams.campaign === "string" ? searchParams.campaign : null);
  if (!campaign) return <Empty>実施回がありません。</Empty>;

  const [members, enrolled] = await Promise.all([loadMembers(companyId, campaign.id), prisma.employee.count({ where: { companyId } })]);
  const { overall, byDept } = analyzeCompany(members, campaign.questionnaire);
  const kindParam = searchParams.kind;
  const kind: ChartKind = kindParam === "MALE" || kindParam === "FEMALE" ? kindParam : "MIXED";

  return (
    <GroupAnalysisView
      company={company.name}
      campaign={campaign}
      enrolled={enrolled}
      overall={overall}
      byDept={byDept}
      basePath={basePath}
      csvHref={`/api/companies/${companyId}/group-csv?campaign=${campaign.id}`}
      dept={typeof searchParams.dept === "string" ? searchParams.dept : undefined}
      kind={kind}
      showHighStress
    />
  );
}

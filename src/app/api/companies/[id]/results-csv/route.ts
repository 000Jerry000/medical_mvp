import { audit, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";
import { getAccessibleCompany, getCampaign } from "@/lib/data";
import { csvResponse } from "@/lib/csv";
import { FOLLOW_UP_LABEL, RESPONSE_STATUS_LABEL, type FollowUpStatus } from "@/lib/constants";
import type { IndividualResult } from "@/lib/stresscheck/scoring";

/** 実施者専用: 個人結果一覧 CSV（結果の記録・保存用） */
export async function GET(req: Request, { params }: RouteContext<"/api/companies/[id]/results-csv">) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (user.role !== "IMPLEMENTER") return new Response("Not Found", { status: 404 });
  const company = await getAccessibleCompany(user, id);
  const campaign = await getCampaign(id, new URL(req.url).searchParams.get("campaign"));
  if (!campaign) return new Response("Not Found", { status: 404 });

  const employees = await prisma.employee.findMany({
    where: { companyId: id },
    orderBy: { employeeNo: "asc" },
    include: { user: true, department: true, responses: { where: { campaignId: campaign.id } } },
  });
  const header = ["社員番号", "氏名", "部署", "性別", "受検状況", "受検日", "高ストレス", "合計点A", "合計点B", "合計点C", "評価点A", "評価点B", "評価点C", "面接指導", "事業者提供同意"];
  const rows = employees.map((e) => {
    const r = e.responses[0];
    const res = r?.status === "SUBMITTED" ? decryptJson<IndividualResult>(r.resultEnc) : null;
    return [
      e.employeeNo,
      e.user.name,
      e.department?.name ?? "",
      e.sex === "MALE" ? "男" : "女",
      RESPONSE_STATUS_LABEL[r?.status ?? "NOT_STARTED"],
      r?.submittedAt?.toISOString().slice(0, 10) ?? "",
      res ? (res.highStress.isHighStress ? "該当" : "非該当") : "",
      res?.sum.A ?? "",
      res?.sum.B ?? "",
      res?.sum.C ?? "",
      res?.converted.A ?? "",
      res?.converted.B ?? "",
      res?.converted.C ?? "",
      r && r.followUpStatus !== "NONE" ? FOLLOW_UP_LABEL[r.followUpStatus as FollowUpStatus] : "",
      r?.interviewRequested ? "申出(みなし)" : r?.consentToShare ? "同意" : "",
    ];
  });
  await audit(user.id, "EXPORT_RESULTS_CSV", { companyId: id, targetType: "Campaign", targetId: campaign.id });
  return csvResponse(`個人結果_${company.name}_${campaign.name}.csv`, [header, ...rows]);
}

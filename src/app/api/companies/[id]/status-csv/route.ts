import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleCompany, getCampaign } from "@/lib/data";
import { canViewSubmissionStatus } from "@/lib/policy";
import { csvResponse } from "@/lib/csv";

/** 受検状況 CSV（結果情報は含まない） */
export async function GET(req: Request, { params }: RouteContext<"/api/companies/[id]/status-csv">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const company = await getAccessibleCompany(user, id);
  if (!canViewSubmissionStatus(user, id)) return new Response("Not Found", { status: 404 });
  const campaign = await getCampaign(id, new URL(req.url).searchParams.get("campaign"));
  if (!campaign) return new Response("Not Found", { status: 404 });

  const employees = await prisma.employee.findMany({
    where: { companyId: id },
    orderBy: { employeeNo: "asc" },
    select: {
      employeeNo: true,
      user: { select: { name: true } },
      department: { select: { name: true } },
      responses: { where: { campaignId: campaign.id }, select: { status: true, submittedAt: true } },
    },
  });
  const rows = employees.map((e) => {
    const r = e.responses[0];
    return [e.employeeNo, e.user.name, e.department?.name ?? "", r?.status === "SUBMITTED" ? "済" : "未", r?.submittedAt?.toISOString().slice(0, 10) ?? ""];
  });
  return csvResponse(`受検状況_${company.name}_${campaign.name}.csv`, [["社員番号", "氏名", "部署", "受検状況", "受検日"], ...rows]);
}

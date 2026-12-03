import { prisma } from "@/lib/db";
import { apiError, apiRoute } from "@/server/api";
import { campaignDto, companyDto } from "@/server/dto";

/** GET /api/v1/companies/{id} — 企業・契約・実施回（受検者数・受検済数の集計のみ。個人の結果は返さない） */
export const GET = apiRoute<{ id: string }>(async (_ctx, { id }) => {
  const c = await prisma.company.findUnique({ where: { id }, include: { _count: { select: { employees: true } }, campaigns: { orderBy: { startsAt: "desc" } } } });
  if (!c) return apiError(404, "NOT_FOUND", "企業が見つかりません");
  const submitted = await prisma.response.groupBy({ by: ["campaignId"], where: { companyId: id, status: "SUBMITTED" }, _count: true });
  const count = new Map(submitted.map((s) => [s.campaignId, s._count]));
  return Response.json({
    data: { ...companyDto(c, c._count.employees), campaigns: c.campaigns.map((k) => ({ ...campaignDto(k), submittedCount: count.get(k.id) ?? 0 })) },
  });
});

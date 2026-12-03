import { prisma } from "@/lib/db";
import { apiRoute, idempotent } from "@/server/api";
import { provisionCompany } from "@/server/companies";
import { companyDto } from "@/server/dto";

/** GET /api/v1/companies — 契約企業の一覧（契約状態・人数枠の使用状況） */
export const GET = apiRoute(async () => {
  const companies = await prisma.company.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { employees: true } } } });
  return Response.json({ data: companies.map((c) => companyDto(c, c._count.employees)) });
});

/** POST /api/v1/companies — 契約企業の発行（担当者アカウント発行・設定メール送信まで） */
export const POST = apiRoute(async (ctx) => {
  const body = await ctx.req.json();
  return idempotent(ctx, "company.provision", async () => {
    const out = await provisionCompany(body, { actorId: null, via: "API" });
    return { status: out.created ? 201 : 200, body: { data: companyDto(out.company, 0), created: out.created, contactUserId: out.contactUserId ?? null, warnings: out.warnings } };
  });
});

import { apiRoute } from "@/server/api";
import { updateContract } from "@/server/companies";
import { companyDto } from "@/server/dto";

/** PATCH /api/v1/companies/{id}/contract — 契約状態・プラン・人数枠・契約終了日の変更 */
export const PATCH = apiRoute<{ id: string }>(async (ctx, { id }) => {
  const out = await updateContract(id, await ctx.req.json(), { actorId: null, via: "API" });
  return Response.json({ data: companyDto(out.company), warnings: out.warnings });
});

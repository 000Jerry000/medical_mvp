import { z } from "zod";
import { apiRoute, idempotent } from "@/server/api";
import { employeeRowSchema, importEmployees } from "@/server/companies";

const bodySchema = z.object({ employees: z.array(employeeRowSchema).min(1).max(1000) });

/** POST /api/v1/companies/{id}/employees — 受検者の一括登録（契約人数枠を超える分はエラー） */
export const POST = apiRoute<{ id: string }>(async (ctx, { id }) => {
  const body = bodySchema.parse(await ctx.req.json());
  return idempotent(ctx, "employees.import", async () => {
    const out = await importEmployees(id, body.employees.map((row, i) => ({ line: i + 1, row })), { actorId: null, via: "API" });
    return { status: 200, body: { created: out.created, errors: out.errors, mail: out.mail } };
  });
});

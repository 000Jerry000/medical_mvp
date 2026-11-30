import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, PageHeader, Stat, Table } from "@/components/ui";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { CAMPAIGN_STATUS_LABEL, PARTNER_KIND_LABEL } from "@/lib/constants";
import { createCompany } from "./actions";

export const metadata: Metadata = { title: "契約企業" };

export default async function AdminHome() {
  await requireRole("SYSTEM_ADMIN");
  const [companies, partners, userCount] = await Promise.all([
    prisma.company.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        partner: true,
        _count: { select: { employees: true } },
        campaigns: { orderBy: { startsAt: "desc" }, take: 1 },
        assignments: { include: { user: true } },
      },
    }),
    prisma.partner.findMany({ orderBy: { name: "asc" } }),
    prisma.user.count(),
  ]);
  const employeeTotal = companies.reduce((n, c) => n + c._count.employees, 0);

  return (
    <>
      <PageHeader title="契約企業（事業場）" description="契約企業の登録・管理、担当者の割り当て、実施回の作成を行います。" />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="契約企業数" value={companies.length} />
        <Stat label="提携先" value={partners.length} sub="社労士事務所・健診会社" />
        <Stat label="登録従業員数" value={employeeTotal} />
        <Stat label="アカウント総数" value={userCount} />
      </div>

      <Card title="企業一覧" className="mb-6">
        <Table>
          <thead>
            <tr>
              <th>企業名</th>
              <th>提携先</th>
              <th className="text-right">従業員</th>
              <th>最新の実施回</th>
              <th>実施者</th>
              <th>契約</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => {
              const camp = c.campaigns[0];
              return (
                <tr key={c.id}>
                  <td>
                    <Link href={`/admin/companies/${c.id}`} className="font-semibold text-brand-700 hover:underline">
                      {c.name}
                    </Link>
                    <p className="font-mono text-[11px] text-gray-400">{c.code}</p>
                  </td>
                  <td className="text-xs">
                    {c.partner ? (
                      <>
                        {c.partner.name}
                        <span className="block text-gray-400">{PARTNER_KIND_LABEL[c.partner.kind]}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right tabular-nums">{c._count.employees}名</td>
                  <td className="text-xs">
                    {camp ? (
                      <>
                        {camp.name} <Badge tone={camp.status === "OPEN" ? "brand" : "gray"}>{CAMPAIGN_STATUS_LABEL[camp.status]}</Badge>
                      </>
                    ) : (
                      "未作成"
                    )}
                  </td>
                  <td className="text-xs">
                    {c.assignments.filter((a) => a.role === "IMPLEMENTER").map((a) => a.user.name).join("、") || <span className="text-alert-600">未割当</span>}
                  </td>
                  <td>{c.contractState === "ACTIVE" ? <Badge tone="brand">有効</Badge> : <Badge tone="alert">停止</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card title="企業を新規登録">
        <ActionForm action={createCompany} submitLabel="登録する" className="grid gap-3 sm:grid-cols-2">
          <Field label="企業名（事業場名）">
            <input name="name" required className={inputClass} placeholder="株式会社〇〇" />
          </Field>
          <Field label="企業コード" hint="ログイン URL 等に使用（半角英小文字・数字・ハイフン）">
            <input name="code" required className={inputClass} placeholder="example-co" />
          </Field>
          <Field label="提携先">
            <select name="partnerId" className={inputClass} defaultValue="">
              <option value="">なし（直接契約）</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}（{PARTNER_KIND_LABEL[p.kind]}）
                </option>
              ))}
            </select>
          </Field>
          <Field label="担当者名">
            <input name="contactName" className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="所在地">
              <input name="address" className={inputClass} />
            </Field>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, Notice, PageHeader, Table, fmtDate, isoDateFromToday } from "@/components/ui";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { CAMPAIGN_STATUS_LABEL, HIGH_STRESS_METHOD_LABEL, PARTNER_KIND_LABEL, QUESTIONNAIRE_LABEL, ROLE_LABEL, type Role } from "@/lib/constants";
import { addDepartment, assignUser, createCampaign, importEmployees, setCampaignStatus, setCompanyState, unassignUser } from "../../actions";

export const metadata: Metadata = { title: "企業詳細" };

export default async function CompanyAdminPage({ params }: PageProps<"/admin/companies/[id]">) {
  await requireRole("SYSTEM_ADMIN");
  const { id } = await params;
  const company = await prisma.company.findUnique({
    where: { id },
    include: {
      partner: true,
      departments: { orderBy: { name: "asc" }, include: { _count: { select: { employees: true } } } },
      campaigns: { orderBy: { startsAt: "desc" }, include: { _count: { select: { responses: { where: { status: "SUBMITTED" } } } } } },
      assignments: { include: { user: true } },
      employees: { orderBy: { employeeNo: "asc" }, include: { user: true, department: true } },
    },
  });
  if (!company) notFound();
  const candidates = await prisma.user.findMany({
    where: { role: { in: ["IMPLEMENTER", "STAFF"] }, isActive: true, assignments: { none: { companyId: id } } },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  const today = isoDateFromToday(0);
  const in30 = isoDateFromToday(30);

  return (
    <>
      <PageHeader
        back={{ href: "/admin", label: "契約企業一覧" }}
        title={company.name}
        description={`企業コード ${company.code}　/　${company.partner ? `${company.partner.name}（${PARTNER_KIND_LABEL[company.partner.kind]}）` : "直接契約"}　/　${company.address ?? ""}`}
        actions={
          <form action={setCompanyState.bind(null, company.id, company.contractState === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}>
            <button className="rounded-lg px-3 py-2 text-sm ring-1 ring-gray-300 hover:bg-gray-50">
              {company.contractState === "ACTIVE" ? "契約を停止する" : "契約を再開する"}
            </button>
          </form>
        }
      />

      <Notice tone="lock">
        システム運営管理者は契約・アカウント管理のみを行います。ストレスチェックの個人結果・受検状況はこの画面には表示されません。
      </Notice>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="実施回">
          <ul className="mb-4 space-y-2">
            {company.campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2">
                <div>
                  <p className="text-sm font-semibold">
                    {c.name} <Badge tone={c.status === "OPEN" ? "brand" : "gray"}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
                  </p>
                  <p className="text-xs text-gray-500">
                    {QUESTIONNAIRE_LABEL[c.questionnaire]}・{HIGH_STRESS_METHOD_LABEL[c.highStressMethod]}・{fmtDate(c.startsAt)}〜{fmtDate(c.endsAt)}
                  </p>
                </div>
                <form action={setCampaignStatus.bind(null, company.id, c.id, c.status === "OPEN" ? "CLOSED" : "OPEN")}>
                  <button className="rounded-lg px-2.5 py-1 text-xs ring-1 ring-gray-300 hover:bg-white">{c.status === "OPEN" ? "終了する" : "再開する"}</button>
                </form>
              </li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">＋ 実施回を作成</summary>
            <ActionForm action={createCampaign.bind(null, company.id)} submitLabel="作成する" className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="名称">
                  <input name="name" required className={inputClass} defaultValue={`${new Date().getFullYear()}年度 ストレスチェック`} />
                </Field>
              </div>
              <Field label="調査票">
                <select name="questionnaire" className={inputClass}>
                  <option value="BJSQ57">57項目版</option>
                  <option value="BJSQ80">80項目版（新職業性ストレス簡易調査票）</option>
                </select>
              </Field>
              <Field label="高ストレス者の選定方法">
                <select name="highStressMethod" className={inputClass}>
                  <option value="SUM">合計点数を使う方法</option>
                  <option value="CONVERTED">素点換算表を使う方法</option>
                </select>
              </Field>
              <Field label="開始日">
                <input type="date" name="startsAt" required defaultValue={today} className={inputClass} />
              </Field>
              <Field label="終了日">
                <input type="date" name="endsAt" required defaultValue={in30} className={inputClass} />
              </Field>
            </ActionForm>
          </details>
        </Card>

        <Card title="担当者（アクセス権）">
          <ul className="mb-4 space-y-2">
            {company.assignments.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2">
                <div>
                  <p className="text-sm font-semibold">
                    {a.user.name}
                    {a.user.qualification && <span className="ml-1 text-xs font-normal text-gray-500">（{a.user.qualification}）</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {ROLE_LABEL[a.role as Role]}・{a.user.organization ?? a.user.email}
                  </p>
                </div>
                <form action={unassignUser.bind(null, company.id, a.userId)}>
                  <button className="rounded-lg px-2.5 py-1 text-xs text-alert-700 ring-1 ring-gray-300 hover:bg-white">解除</button>
                </form>
              </li>
            ))}
          </ul>
          <ActionForm action={assignUser.bind(null, company.id)} submitLabel="担当に追加" className="space-y-3">
            <Field label="追加するアカウント">
              <select name="userId" className={inputClass} required>
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {ROLE_LABEL[u.role as Role]}：{u.name}（{u.organization ?? u.email}）
                  </option>
                ))}
              </select>
            </Field>
          </ActionForm>
        </Card>

        <Card title="部署">
          <ul className="mb-4 flex flex-wrap gap-2">
            {company.departments.map((d) => (
              <li key={d.id} className="rounded-full bg-gray-100 px-3 py-1 text-sm">
                {d.name} <span className="text-xs text-gray-500">{d._count.employees}名</span>
              </li>
            ))}
          </ul>
          <ActionForm action={addDepartment.bind(null, company.id)} submitLabel="部署を追加" className="flex flex-wrap items-end gap-3">
            <input name="name" placeholder="部署名" className={`${inputClass} !mt-0 max-w-xs`} />
          </ActionForm>
        </Card>

        <Card title="従業員の一括登録（CSV）">
          <ActionForm action={importEmployees.bind(null, company.id)} submitLabel="登録して案内メールを送信">
            <Field label="CSV（社員番号,氏名,メールアドレス,性別,部署名,生年）" hint="Excel から貼り付け可。性別は「男」「女」。登録者には初期パスワード付きの案内メールが送信されます。">
              <textarea
                name="csv"
                rows={5}
                className={`${inputClass} font-mono text-xs`}
                placeholder={"社員番号,氏名,メールアドレス,性別,部署名,生年\nS9001,山本 太一,yamamoto@example.jp,男,営業部,1990"}
              />
            </Field>
          </ActionForm>
        </Card>
      </div>

      <Card title={`従業員一覧（${company.employees.length}名）`} className="mt-6">
        <Table>
          <thead>
            <tr>
              <th>社員番号</th>
              <th>氏名</th>
              <th>部署</th>
              <th>メールアドレス</th>
              <th>最終ログイン</th>
            </tr>
          </thead>
          <tbody>
            {company.employees.map((e) => (
              <tr key={e.id}>
                <td className="font-mono text-xs">{e.employeeNo}</td>
                <td>{e.user.name}</td>
                <td>{e.department?.name ?? "—"}</td>
                <td className="font-mono text-xs">{e.user.email}</td>
                <td className="text-xs">{e.user.lastLoginAt ? fmtDate(e.user.lastLoginAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

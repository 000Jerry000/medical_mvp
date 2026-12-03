import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { loadIndividualResult } from "@/lib/data";
import { Badge, Card, PageHeader, buttonClass, fmtDateTime } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { ResultReport } from "@/components/result-report";
import { ActionForm, inputClass } from "@/components/action-form";
import { FOLLOW_UP_LABEL, FOLLOW_UP_STATUS, type FollowUpStatus } from "@/lib/constants";
import { addNote, sendInterviewGuide, updateFollowUp } from "../../actions";

export const metadata: Metadata = { title: "個人結果（実施者）" };

export default async function ResponseDetail({ params }: PageProps<"/implementer/responses/[id]">) {
  const user = await requireRole("IMPLEMENTER");
  const { id } = await params;
  const { response: r, result, notes } = await loadIndividualResult(user, id);
  const high = result.highStress.isHighStress;

  return (
    <>
      <PageHeader
        back={{ href: `/implementer/companies/${r.companyId}`, label: `${r.company.name} 受検結果一覧` }}
        title={`${r.employee.user.name}（${r.employee.employeeNo}）`}
        description={`${r.company.name}　${r.employee.department?.name ?? ""}　受検日 ${fmtDateTime(r.submittedAt)}`}
        actions={<PdfButton path={`/implementer/responses/${id}`} />}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <ResultReport
          result={result}
          meta={{
            name: r.employee.user.name,
            employeeNo: r.employee.employeeNo,
            company: r.company.name,
            department: r.employee.department?.name ?? null,
            campaign: r.campaign.name,
            submittedAt: r.submittedAt,
            implementer: `${user.name}（${user.qualification}）`,
          }}
        />
        <aside className="no-print space-y-4">
          <Card title="判定サマリー">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-gray-500">判定</dt>
              <dd>{high ? <Badge tone="alert">高ストレス</Badge> : <Badge>非該当</Badge>}</dd>
              <dt className="text-gray-500">合計点方式</dt>
              <dd className="tabular-nums">
                A {result.sum.A} / B {result.sum.B} / C {result.sum.C}
                <span className="ml-1 text-xs">{result.highStress.bySum ? "（該当）" : ""}</span>
              </dd>
              <dt className="text-gray-500">素点換算方式</dt>
              <dd className="tabular-nums">
                A {result.converted.A} / B {result.converted.B} / C {result.converted.C}
                <span className="ml-1 text-xs">{result.highStress.byConverted ? "（該当）" : ""}</span>
              </dd>
              <dt className="text-gray-500">事業者提供</dt>
              <dd>{r.interviewRequested ? "面接指導申出（みなし同意）" : r.consentToShare ? "本人同意あり" : "同意なし"}</dd>
            </dl>
            <p className="mt-3 text-xs text-gray-500">
              両方式の結果を参考表示しています。判定は実施回で選択した方式（{result.highStress.method === "SUM" ? "合計点数" : "素点換算表"}）に基づきます。
            </p>
          </Card>

          {high && (
            <Card title="面接指導の勧奨・対応">
              <ActionForm action={updateFollowUp.bind(null, r.id)} submitLabel="更新" resetOnSuccess={false}>
                <select name="status" defaultValue={r.followUpStatus} className={inputClass}>
                  {FOLLOW_UP_STATUS.map((s) => (
                    <option key={s} value={s}>
                      {FOLLOW_UP_LABEL[s as FollowUpStatus]}
                    </option>
                  ))}
                </select>
              </ActionForm>
              <form action={sendInterviewGuide.bind(null, r.id)} className="mt-4 border-t border-gray-100 pt-4">
                <button className={buttonClass()}>面接指導の勧奨メールを本人に送信</button>
                <p className="mt-1 text-xs text-gray-500">本人にのみ送信されます（事業者には送信されません）。</p>
              </form>
            </Card>
          )}

          <Card title="対応メモ（実施者のみ閲覧可）">
            <ul className="mb-4 space-y-3">
              {notes.length === 0 && <li className="text-sm text-gray-500">記録はありません。</li>}
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg bg-gray-50 p-3 text-sm">
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {n.author}・{fmtDateTime(n.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
            <ActionForm action={addNote.bind(null, r.id)} submitLabel="メモを追加">
              <textarea name="body" rows={3} className={inputClass} placeholder="例: 本人と電話で状況確認。面接日程を調整中。" />
            </ActionForm>
          </Card>
        </aside>
      </div>
    </>
  );
}

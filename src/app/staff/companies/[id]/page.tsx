import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAccessibleCompany, getCampaign } from "@/lib/data";
import { canCorrectEmployeeEmail, employerMayReceive } from "@/lib/policy";
import { isAnswerable } from "@/lib/campaign";
import { isServiceEnabled } from "@/lib/contract";
import { MailStatus } from "@/components/mail-status";
import { Badge, Card, Empty, Notice, PageHeader, Stat, Table, buttonClass, fmtDate, fmtDateTime, pct } from "@/components/ui";
import { ActionForm, Field, InlineAction, inputClass } from "@/components/action-form";
import { CONTRACT_STATUS_LABEL, MAIL_ERROR_STATUSES, QUESTIONNAIRE_LABEL, RESPONSE_STATUS_LABEL, type ContractStatus } from "@/lib/constants";
import { correctEmail, resendLink, sendInvitations, sendReminders } from "../../actions";

export const metadata: Metadata = { title: "受検状況" };

export default async function StaffCompany({ params }: PageProps<"/staff/companies/[id]">) {
  const user = await requireRole("STAFF");
  const { id } = await params;
  const company = await getAccessibleCompany(user, id);
  const campaign = await getCampaign(id);
  if (!campaign) return <Empty>実施回がありません。</Empty>;

  // 受検状況のみを取得（結果・高ストレス有無は select しない）
  const employees = await prisma.employee.findMany({
    where: { companyId: id },
    orderBy: [{ department: { name: "asc" } }, { employeeNo: "asc" }],
    select: {
      id: true,
      employeeNo: true,
      user: { select: { name: true, email: true, emailStatus: true, emailStatusDetail: true } },
      department: { select: { name: true } },
      responses: { where: { campaignId: campaign.id }, select: { id: true, status: true, submittedAt: true, consentToShare: true, interviewRequested: true } },
    },
  });
  // 受検者ごとの最新の送信メール（配信状況・不達の表示用）
  const mails = await prisma.mailLog.findMany({
    where: { campaignId: campaign.id, employeeId: { in: employees.map((e) => e.id) } },
    orderBy: { createdAt: "desc" },
    select: { employeeId: true, kind: true, status: true, statusDetail: true, createdAt: true },
  });
  const latestMail = new Map<string, (typeof mails)[number]>();
  for (const m of mails) if (m.employeeId && !latestMail.has(m.employeeId)) latestMail.set(m.employeeId, m);
  const rows = employees.map((e) => ({ e, r: e.responses[0], mail: latestMail.get(e.id) }));
  const undelivered = rows.filter((x) => (x.mail && MAIL_ERROR_STATUSES.includes(x.mail.status)) || x.e.user.emailStatus !== "OK");
  const notInvited = rows.filter((x) => !x.mail).length;
  const answerable = isAnswerable(campaign);
  const serviceEnabled = isServiceEnabled(company.contractStatus);
  const submitted = rows.filter((x) => x.r?.status === "SUBMITTED").length;
  const unsubmitted = rows.filter((x) => x.r?.status !== "SUBMITTED");

  // 本人同意（または面接指導の申出）がある受検者のみ、結果を取得
  const shared = await prisma.response.findMany({
    where: { campaignId: campaign.id, status: "SUBMITTED", OR: [{ consentToShare: true }, { interviewRequested: true }] },
    include: { employee: { include: { user: true, department: true } } },
    orderBy: { consentAt: "desc" },
  });
  const lastReminder = await prisma.mailLog.findFirst({ where: { campaignId: campaign.id, kind: "REMINDER" }, orderBy: { createdAt: "desc" } });

  return (
    <>
      <PageHeader
        back={{ href: "/staff", label: "担当企業" }}
        title={company.name}
        description={`${campaign.name}（${QUESTIONNAIRE_LABEL[campaign.questionnaire]}）${fmtDate(campaign.startsAt)}〜${fmtDate(campaign.endsAt)}`}
        actions={
          <>
            <Link href={`/staff/companies/${id}/analysis`} className={buttonClass("primary")}>
              集団分析
            </Link>
            <a href={`/api/companies/${id}/status-csv?campaign=${campaign.id}`} className={buttonClass()}>
              受検状況CSV
            </a>
          </>
        }
      />

      {!serviceEnabled && (
        <div className="mb-4">
          <Notice tone="warn">契約が「{CONTRACT_STATUS_LABEL[company.contractStatus as ContractStatus]}」のため、受検・メール送信は停止しています。</Notice>
        </div>
      )}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="対象者" value={`${rows.length}名`} />
        <Stat label="受検済" value={`${submitted}名`} sub={pct(submitted, rows.length)} tone="brand" />
        <Stat label="未受検・回答中" value={`${unsubmitted.length}名`} tone={unsubmitted.length ? "alert" : "default"} />
        <Stat label="メール不達" value={`${undelivered.length}名`} sub={undelivered.length ? "アドレスの確認が必要です" : undefined} tone={undelivered.length ? "alert" : "default"} />
        <Stat label="前回リマインド" value={lastReminder ? fmtDate(lastReminder.createdAt) : "—"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card title="受検状況">
          <Notice tone="lock">
            実施事務従事者には受検の有無とメールの配信状況のみ表示されます。個人の結果・高ストレス該当の有無は、本人の同意がない限り閲覧できません。
            「再送」は本人の登録アドレスへ個人専用URLを送り直します（URL は画面に表示されません）。
          </Notice>
          <div className="mt-4">
            <Table>
              <thead>
                <tr>
                  <th>社員番号</th>
                  <th>氏名</th>
                  <th>部署</th>
                  <th>受検状況</th>
                  <th>受検日</th>
                  <th>案内メール</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, r, mail }) => (
                  <tr key={e.id}>
                    <td className="font-mono text-xs">{e.employeeNo}</td>
                    <td>{e.user.name}</td>
                    <td className="text-xs">{e.department?.name ?? "—"}</td>
                    <td>
                      <Badge tone={r?.status === "SUBMITTED" ? "brand" : r?.status === "IN_PROGRESS" ? "amber" : "gray"}>
                        {r?.status === "SUBMITTED" ? "済" : RESPONSE_STATUS_LABEL[r?.status ?? "NOT_STARTED"]}
                      </Badge>
                    </td>
                    <td className="text-xs tabular-nums">{fmtDate(r?.submittedAt)}</td>
                    <td>
                      <MailStatus mail={mail} emailStatus={e.user.emailStatus} emailStatusDetail={e.user.emailStatusDetail} />
                    </td>
                    <td className="space-y-1">
                      {serviceEnabled && (answerable || r?.status === "SUBMITTED") && (
                        <InlineAction action={resendLink.bind(null, id, campaign.id, e.id)} label="再送" />
                      )}
                      {(e.user.emailStatus !== "OK" || (mail && MAIL_ERROR_STATUSES.includes(mail.status))) &&
                        canCorrectEmployeeEmail(user, id, r?.status) && (
                          <details className="text-xs">
                            <summary className="cursor-pointer text-alert-700">アドレス修正</summary>
                            <ActionForm action={correctEmail.bind(null, id, campaign.id, e.id)} submitLabel="修正して送信" className="mt-1 space-y-1">
                              <input name="email" type="email" required defaultValue={e.user.email} className={`${inputClass} !mt-0 text-xs`} />
                            </ActionForm>
                          </details>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="受検案内メール">
            {campaign.invitationSentAt ? (
              <p className="text-xs text-gray-500">一斉送信: {fmtDateTime(campaign.invitationSentAt)}</p>
            ) : (
              <p className="text-xs text-gray-500">{campaign.autoInvite ? `開始日（${fmtDate(campaign.startsAt)}）に自動送信されます。` : "まだ送信していません。"}</p>
            )}
            {answerable && serviceEnabled && notInvited > 0 ? (
              <div className="mt-3">
                <ActionForm action={sendInvitations.bind(null, id, campaign.id)} submitLabel={`未案内の ${notInvited}名に送信`}>
                  <p className="text-xs text-gray-500">まだ案内メールを受け取っていない受検者（追加登録者など）に、個人専用URL付きの案内を送ります。</p>
                </ActionForm>
              </div>
            ) : (
              <p className="mt-2 text-sm text-gray-500">{answerable ? "全員に案内済みです。" : "実施期間外です。"}</p>
            )}
          </Card>

          <Card title="受検リマインド">
            {!answerable || !serviceEnabled ? (
              <p className="text-sm text-gray-500">実施期間外のため送信できません。</p>
            ) : unsubmitted.length === 0 ? (
              <p className="text-sm text-gray-500">全員が受検済みです。</p>
            ) : (
              <ActionForm action={sendReminders.bind(null, id, campaign.id)} submitLabel={`未受検者 ${unsubmitted.length}名に送信`}>
                <p className="text-xs text-gray-500">未受検・回答中の方へ、個人専用URL付きの受検期限のお知らせを送信します。</p>
                <Field label="追加メッセージ（任意）">
                  <textarea name="message" rows={3} className={inputClass} placeholder="例: 業務時間内に受検いただいて構いません。" />
                </Field>
              </ActionForm>
            )}
            {lastReminder && <p className="mt-3 text-xs text-gray-500">前回送信: {fmtDateTime(lastReminder.createdAt)}</p>}
          </Card>

          <Card title="本人同意により提供された結果">
            <p className="mb-3 text-xs text-gray-500">
              結果の提供に同意した方、または面接指導を申し出た方（同意したものとみなされます）のみ表示されます。
            </p>
            {shared.length === 0 ? (
              <p className="text-sm text-gray-500">該当者はいません。</p>
            ) : (
              <ul className="space-y-2">
                {shared.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2">
                    <div className="text-sm">
                      {r.employee.user.name}
                      <span className="block text-[11px] text-gray-500">
                        {r.employee.department?.name}・{r.interviewRequested ? "面接指導申出" : "同意"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {employerMayReceive(r) && r.isHighStress && <Badge tone="alert">高ストレス</Badge>}
                      <Link href={`/staff/responses/${r.id}`} className="text-xs font-semibold text-brand-700 hover:underline">
                        結果
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

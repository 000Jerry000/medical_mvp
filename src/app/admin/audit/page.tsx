import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Card, PageHeader, Table, fmtDateTime } from "@/components/ui";
import { ROLE_LABEL, type Role } from "@/lib/constants";

export const metadata: Metadata = { title: "監査ログ" };

const ACTION_LABEL: Record<string, string> = {
  LOGIN: "ログイン",
  LOGIN_FAILED: "ログイン失敗",
  LOGOUT: "ログアウト",
  RESPONSE_SUBMITTED: "受検回答の提出",
  CONSENT_GRANTED: "結果提供に同意",
  CONSENT_WITHDRAWN: "結果提供の同意を撤回",
  INTERVIEW_REQUESTED: "面接指導の申出",
  VIEW_INDIVIDUAL_RESULT: "個人結果の閲覧",
  FOLLOWUP_UPDATED: "面接指導ステータス更新",
  NOTE_ADDED: "対応メモ追加",
  REMINDER_SENT: "受検リマインド送信",
  EXPORT_GROUP_CSV: "集団分析 CSV 出力",
  EXPORT_RESULTS_CSV: "個人結果 CSV 出力",
  COMPANY_CREATED: "企業登録",
  COMPANY_SUSPENDED: "契約停止",
  COMPANY_ACTIVATED: "契約再開",
  CAMPAIGN_CREATED: "実施回作成",
  CAMPAIGN_OPENED: "実施回再開",
  CAMPAIGN_CLOSED: "実施回終了",
  ASSIGNMENT_ADDED: "担当追加",
  ASSIGNMENT_REMOVED: "担当解除",
  EMPLOYEES_IMPORTED: "従業員一括登録",
  ACCOUNT_CREATED: "アカウント発行",
  ACCOUNT_DISABLED: "アカウント停止",
  ACCOUNT_ENABLED: "アカウント再開",
};

export default async function AuditPage() {
  await requireRole("SYSTEM_ADMIN");
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { user: true } });
  const companies = new Map((await prisma.company.findMany()).map((c) => [c.id, c.name]));

  return (
    <>
      <PageHeader title="監査ログ" description="ログイン・個人結果の閲覧・同意・権限操作などを記録します（直近 200 件）。本番では改ざん防止のため追記専用ストレージへ転送します。" />
      <Card>
        <Table>
          <thead>
            <tr>
              <th>日時</th>
              <th>操作者</th>
              <th>操作</th>
              <th>企業</th>
              <th>詳細</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="whitespace-nowrap text-xs tabular-nums">{fmtDateTime(l.createdAt)}</td>
                <td className="text-xs">
                  {l.user ? (
                    <>
                      {l.user.name}
                      <span className="block text-gray-400">{ROLE_LABEL[l.user.role as Role]}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-sm">{ACTION_LABEL[l.action] ?? l.action}</td>
                <td className="text-xs">{l.companyId ? companies.get(l.companyId) : "—"}</td>
                <td className="max-w-[260px] truncate text-xs text-gray-500">
                  {l.detail ?? (l.targetType ? `${l.targetType}:${l.targetId?.slice(-6)}` : "")}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

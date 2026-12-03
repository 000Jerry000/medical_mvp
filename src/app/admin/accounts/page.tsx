import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge, Card, PageHeader, Table, fmtDateTime } from "@/components/ui";
import { ActionForm, Field, InlineAction, inputClass } from "@/components/action-form";
import { ROLE_LABEL, type Role } from "@/lib/constants";
import { createAccount, resendAccountSetup, setAccountActive } from "../actions";

export const metadata: Metadata = { title: "アカウント" };

export default async function AccountsPage() {
  const me = await requireRole("SYSTEM_ADMIN");
  const users = await prisma.user.findMany({
    where: { role: { not: "EMPLOYEE" } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    include: { assignments: { include: { company: true } } },
  });

  return (
    <>
      <PageHeader title="管理者アカウント" description="実施者・実施事務従事者・運営管理者のアカウント発行と停止。受検者（従業員）は各企業画面の CSV 一括登録で登録します（受検者にパスワードはありません）。" />

      <Card title="アカウントを発行" className="mb-6">
        <ActionForm action={createAccount} submitLabel="発行する" className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <Field label="権限">
            <select name="role" className={inputClass}>
              <option value="IMPLEMENTER">実施者（医師・保健師等）</option>
              <option value="STAFF">実施事務従事者（企業担当者・社労士等）</option>
              <option value="SYSTEM_ADMIN">システム運営管理者</option>
            </select>
          </Field>
          <Field label="資格（実施者のみ）" hint="ストレスチェック指針で定める実施者の資格">
            <select name="qualification" className={inputClass} defaultValue="">
              <option value="">—</option>
              <option>医師</option>
              <option>保健師</option>
              <option>歯科医師</option>
              <option>看護師</option>
              <option>精神保健福祉士</option>
              <option>公認心理師</option>
            </select>
          </Field>
          <Field label="氏名">
            <input name="name" required className={inputClass} />
          </Field>
          <Field label="メールアドレス（ログインID）">
            <input name="email" type="email" required className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="所属（社労士事務所・健診会社・企業名など）">
              <input name="organization" className={inputClass} />
            </Field>
          </div>
        </ActionForm>
        <p className="mt-3 text-xs text-gray-500">
          ※ 人事権を持つ者は実施事務従事者になれません（指針）。発行時に所属・役職をご確認ください。
          パスワードは発行者にも分からない方式です。本人宛てに設定用URL（72時間・1回限り）をメールで送り、本人が設定します。DB には bcrypt ハッシュのみ保存されます。
        </p>
      </Card>

      <Card title={`アカウント一覧（${users.length}件）`}>
        <Table>
          <thead>
            <tr>
              <th>氏名</th>
              <th>権限</th>
              <th>所属</th>
              <th>担当企業</th>
              <th>最終ログイン</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <p className="font-semibold">{u.name}</p>
                  <p className="font-mono text-[11px] text-gray-500">{u.email}</p>
                </td>
                <td className="text-xs">
                  {ROLE_LABEL[u.role as Role]}
                  {u.qualification && <span className="block text-gray-500">{u.qualification}</span>}
                </td>
                <td className="text-xs">{u.organization ?? "—"}</td>
                <td className="text-xs">{u.assignments.map((a) => a.company.name).join("、") || "—"}</td>
                <td className="text-xs">
                  {u.passwordHash ? fmtDateTime(u.lastLoginAt) : <Badge tone="amber">パスワード未設定</Badge>}
                  {u.id !== me.id && (
                    <div className="mt-1">
                      <InlineAction action={resendAccountSetup.bind(null, u.id)} label={u.passwordHash ? "再設定メール" : "設定メール再送"} />
                    </div>
                  )}
                </td>
                <td>
                  {u.id === me.id ? (
                    <Badge tone="brand">ログイン中</Badge>
                  ) : (
                    <form action={setAccountActive.bind(null, u.id, !u.isActive)} className="flex items-center gap-2">
                      {u.isActive ? <Badge tone="brand">有効</Badge> : <Badge tone="alert">停止</Badge>}
                      <button className="text-xs text-gray-600 underline">{u.isActive ? "停止" : "再開"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

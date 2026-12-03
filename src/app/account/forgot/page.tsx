import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { forgotPassword } from "./actions";

export const metadata: Metadata = { title: "パスワード再設定" };

export default function ForgotPage() {
  return (
    <PublicShell title="パスワード再設定">
      <p>実施者・実施事務従事者・運営管理者の方は、登録メールアドレスを入力してください。再設定用のURLを送信します。</p>
      <p className="text-xs text-gray-500">受検者（従業員）の方はパスワードはありません。案内メールを紛失した場合は「個人専用URLの再送信」をご利用ください。</p>
      <ActionForm action={forgotPassword} submitLabel="再設定URLを送信">
        <Field label="メールアドレス">
          <input name="email" type="email" required autoComplete="email" className={inputClass} />
        </Field>
      </ActionForm>
    </PublicShell>
  );
}

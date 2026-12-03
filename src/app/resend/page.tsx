import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { requestResend } from "./actions";

export const metadata: Metadata = { title: "個人専用URLの再送信" };

export default function ResendPage() {
  return (
    <PublicShell title="個人専用URLの再送信">
      <p>ストレスチェックの案内メールを紛失した方は、会社に登録されているメールアドレスを入力してください。受検用の個人専用URLを再送信します。</p>
      <ActionForm action={requestResend} submitLabel="再送信する">
        <Field label="メールアドレス">
          <input name="email" type="email" required autoComplete="email" className={inputClass} placeholder="you@example.co.jp" />
        </Field>
      </ActionForm>
      <ul className="list-disc space-y-1 pl-5 text-xs text-gray-500">
        <li>受検の途中でも、再送信されたURLから続きを回答できます。</li>
        <li>実施期間が終了した後は再送信できません。</li>
        <li>1時間に3回まで送信できます。</li>
      </ul>
    </PublicShell>
  );
}

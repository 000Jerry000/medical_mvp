import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/public-shell";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { inspectPasswordToken, PASSWORD_RULE } from "@/server/accounts";
import { setPassword } from "./actions";

export const metadata: Metadata = { title: "パスワードの設定" };

export default async function PasswordPage({ params }: PageProps<"/account/password/[token]">) {
  const { token } = await params;
  const t = await inspectPasswordToken(token);
  if (!t) {
    return (
      <PublicShell title="URLが無効です">
        <p>このURLは有効期限が切れているか、既に使用されています。</p>
        <p>
          <Link href="/account/forgot" className="font-semibold text-brand-700 underline">
            パスワード再設定
          </Link>
          から、新しいURLを受け取ってください。
        </p>
      </PublicShell>
    );
  }
  return (
    <PublicShell title={t.purpose === "SETUP" ? "パスワードの設定" : "パスワードの再設定"}>
      <p>
        {t.name} さん（{t.email}）のパスワードを設定します。{PASSWORD_RULE}。
      </p>
      <ActionForm action={setPassword.bind(null, token)} submitLabel="設定する" resetOnSuccess={false}>
        <Field label="新しいパスワード">
          <input name="password" type="password" autoComplete="new-password" required minLength={10} className={inputClass} />
        </Field>
        <Field label="新しいパスワード（確認）">
          <input name="confirm" type="password" autoComplete="new-password" required minLength={10} className={inputClass} />
        </Field>
      </ActionForm>
    </PublicShell>
  );
}

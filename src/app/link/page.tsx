import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/public-shell";

export const metadata: Metadata = { title: "URL を確認してください" };

const MESSAGES: Record<string, { title: string; body: string; resend: boolean }> = {
  EXPIRED: {
    title: "このURLの有効期限は終了しました",
    body: "ストレスチェックの実施期間が終了したため、このURLは無効になりました。結果の写しが必要な場合は、実施者（医師・保健師等）にお問い合わせください。",
    resend: false,
  },
  NOT_STARTED: {
    title: "実施期間前です",
    body: "ストレスチェックの実施期間がまだ始まっていません。開始日以降に、同じURLから受検してください。",
    resend: false,
  },
  REVOKED: {
    title: "このURLは無効です",
    body: "このURLは再発行されたため使用できません。最新の案内メールに記載されたURLを開いてください。",
    resend: true,
  },
  SUSPENDED: {
    title: "現在ご利用いただけません",
    body: "現在このサービスをご利用いただけません。お勤め先のご担当者にお問い合わせください。",
    resend: false,
  },
  INVALID: {
    title: "URLが正しくありません",
    body: "URLが途中で切れている可能性があります。案内メールのURLを省略せずに開いてください。",
    resend: true,
  },
};

export default async function LinkStatePage({ searchParams }: PageProps<"/link">) {
  const { state } = await searchParams;
  const m = MESSAGES[String(state)] ?? MESSAGES.INVALID;
  return (
    <PublicShell title={m.title}>
      <p>{m.body}</p>
      {m.resend && (
        <p>
          案内メールを紛失した場合は、
          <Link href="/resend" className="font-semibold text-brand-700 underline">
            個人専用URLの再送信
          </Link>
          から、登録されているメールアドレス宛てに再送信できます。
        </p>
      )}
    </PublicShell>
  );
}

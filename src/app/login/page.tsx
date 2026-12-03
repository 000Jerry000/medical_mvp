import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { openDemoEmployeeLink } from "./actions";

export const metadata: Metadata = { title: "ログイン" };

const DEMO_EMPLOYEES = [
  { email: "emp.sakura.001@demo.jp", label: "未受検の従業員", note: "さくらテック 開発部" },
  { email: "emp.sakura.002@demo.jp", label: "回答途中の従業員", note: "途中保存から再開" },
  { email: "emp.sakura.003@demo.jp", label: "受検済（高ストレス）", note: "結果・PDF・面接指導の申出" },
  { email: "emp.aoba.001@demo.jp", label: "実施期間が終了した従業員", note: "URL が自動で無効になる例" },
];

const DEMO_ADMINS = [
  { email: "doctor@demo.jp", label: "実施者（産業医）", note: "個人結果・高ストレス者・面接指導" },
  { email: "hoken@demo.jp", label: "実施者（保健師）", note: "健診会社所属・介護事業所担当" },
  { email: "sharoushi@demo.jp", label: "実施事務従事者（社労士）", note: "受検状況・再送・不達・集団分析" },
  { email: "hr@sakura-tech.demo.jp", label: "実施事務従事者（企業担当）", note: "さくらテック 総務" },
  { email: "admin@demo.jp", label: "システム運営管理者", note: "契約・人数枠・API キー・送信メール" },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const demo = process.env.DEMO_MODE === "true";
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
      <div className={`grid w-full gap-8 ${demo ? "max-w-5xl lg:grid-cols-[minmax(0,420px)_1fr]" : "max-w-md"}`}>
        <div className="space-y-4">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 sm:p-8">
            <div className="mb-6">
              <p className="text-xs font-semibold tracking-widest text-brand-600">STRESS CHECK CLOUD</p>
              <h1 className="mt-1 text-2xl font-bold">管理者ログイン</h1>
              <p className="mt-2 text-sm text-gray-600">実施者・実施事務従事者・運営管理者の方</p>
            </div>
            {sp.password === "updated" && (
              <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800 ring-1 ring-brand-200">パスワードを設定しました。ログインしてください。</p>
            )}
            <LoginForm />
            <p className="mt-4 text-right text-xs">
              <Link href="/account/forgot" className="text-brand-700 hover:underline">
                パスワードを忘れた方
              </Link>
            </p>
          </section>

          <section className="rounded-2xl bg-white p-6 text-sm shadow-sm ring-1 ring-black/5">
            <h2 className="font-bold">受検者（従業員）の方へ</h2>
            <p className="mt-2 text-gray-600">
              ID・パスワードは不要です。会社から届いた<strong>案内メールの個人専用URL</strong>を開いて受検してください。
            </p>
            <Link href="/resend" className="mt-3 inline-block font-semibold text-brand-700 hover:underline">
              案内メールを紛失した方（URLの再送信） →
            </Link>
          </section>
        </div>

        {demo && (
          <section>
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              デモ環境です。表示されるデータはすべて架空のものです。下のカードから各ロールの画面を確認できます。
            </p>
            <h2 className="text-sm font-semibold text-gray-700">受検者（個人専用URLで開く）</h2>
            <p className="mt-1 text-xs text-gray-500">本番では URL はメールでのみ届きます。デモでは各受検者の URL を直接開きます。</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {DEMO_EMPLOYEES.map((a) => (
                <form key={a.email} action={openDemoEmployeeLink.bind(null, a.email)}>
                  <DemoCard {...a} />
                </form>
              ))}
            </div>
            <h2 className="mt-6 text-sm font-semibold text-gray-700">
              管理者（パスワードは共通: <code className="rounded bg-gray-200 px-1.5 py-0.5">demo1234</code>）
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {DEMO_ADMINS.map((a) => (
                <DemoCard key={a.email} {...a} fill />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function DemoCard({ email, label, note, fill = false }: { email: string; label: string; note: string; fill?: boolean }) {
  return (
    <button
      type={fill ? "button" : "submit"}
      data-demo-email={fill ? email : undefined}
      className={`${fill ? "demo-fill " : ""}w-full rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-black/5 transition hover:ring-brand-500`}
    >
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block text-xs text-gray-500">{note}</span>
      <span className="mt-1 block truncate font-mono text-[11px] text-brand-700">{email}</span>
    </button>
  );
}

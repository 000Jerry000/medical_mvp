import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "ログイン" };

const DEMO_ACCOUNTS = [
  { group: "受検者（従業員）", email: "emp.sakura.001@demo.jp", label: "未受検の従業員", note: "さくらテック 開発部" },
  { group: "受検者（従業員）", email: "emp.sakura.002@demo.jp", label: "回答途中の従業員", note: "途中保存から再開" },
  { group: "受検者（従業員）", email: "emp.sakura.003@demo.jp", label: "受検済（高ストレス）", note: "結果・面接指導案内" },
  { group: "管理者", email: "doctor@demo.jp", label: "実施者（産業医）", note: "個人結果・高ストレス者・面接指導" },
  { group: "管理者", email: "hoken@demo.jp", label: "実施者（保健師）", note: "健診会社所属・介護事業所担当" },
  { group: "管理者", email: "sharoushi@demo.jp", label: "実施事務従事者（社労士）", note: "受検状況・集団分析のみ" },
  { group: "管理者", email: "hr@sakura-tech.demo.jp", label: "実施事務従事者（企業担当）", note: "さくらテック 総務" },
  { group: "管理者", email: "admin@demo.jp", label: "システム運営管理者", note: "契約企業・アカウント発行" },
];

export default async function LoginPage() {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
      <div className="grid w-full max-w-5xl gap-8 lg:grid-cols-[minmax(0,420px)_1fr]">
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 sm:p-8">
          <div className="mb-6">
            <p className="text-xs font-semibold tracking-widest text-brand-600">STRESS CHECK CLOUD</p>
            <h1 className="mt-1 text-2xl font-bold">ストレスチェック クラウド</h1>
            <p className="mt-2 text-sm text-gray-600">労働安全衛生法に基づくストレスチェックの受検・実施・管理</p>
          </div>
          <LoginForm />
          <p className="mt-6 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
            これはデモ環境です。表示されるデータはすべて架空のものです。
          </p>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-gray-700">デモアカウント（パスワードは共通: <code className="rounded bg-gray-200 px-1.5 py-0.5">demo1234</code>）</h2>
          <p className="mt-1 text-xs text-gray-500">クリックするとログインフォームに入力されます。</p>
          {["受検者（従業員）", "管理者"].map((g) => (
            <div key={g} className="mt-4">
              <h3 className="mb-2 text-xs font-semibold text-gray-500">{g}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.filter((a) => a.group === g).map((a) => (
                  <DemoButton key={a.email} {...a} />
                ))}
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}

function DemoButton({ email, label, note }: { email: string; label: string; note: string }) {
  return (
    <button
      type="button"
      data-demo-email={email}
      className="demo-fill rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-black/5 transition hover:ring-brand-500"
    >
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block text-xs text-gray-500">{note}</span>
      <span className="mt-1 block truncate font-mono text-[11px] text-brand-700">{email}</span>
    </button>
  );
}

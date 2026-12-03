import Link from "next/link";
import type { ReactNode } from "react";

/** ログイン不要の公開ページ（URL 再送信・パスワード設定など）の枠 */
export function PublicShell({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
      <section className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 sm:p-8`}>
        <Link href="/login" className="mb-5 flex items-center gap-2 font-bold">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600 text-sm text-white">SC</span>
          <span>ストレスチェック クラウド</span>
        </Link>
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="mt-4 space-y-4 text-sm text-gray-700">{children}</div>
      </section>
    </main>
  );
}

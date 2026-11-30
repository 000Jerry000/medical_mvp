import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg flex-1 px-4 py-20 text-center">
      <p className="text-5xl font-bold text-gray-300">404</p>
      <h1 className="mt-4 text-xl font-bold">ページが見つかりません</h1>
      <p className="mt-2 text-sm text-gray-600">URL が誤っているか、閲覧権限のないデータです。</p>
      <Link href="/" className="mt-6 inline-block text-brand-700 underline">
        ホームに戻る
      </Link>
    </main>
  );
}

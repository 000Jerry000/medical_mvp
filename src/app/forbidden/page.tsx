import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto max-w-lg flex-1 px-4 py-20 text-center">
      <p className="text-5xl font-bold text-gray-300">403</p>
      <h1 className="mt-4 text-xl font-bold">このページを閲覧する権限がありません</h1>
      <p className="mt-2 text-sm text-gray-600">
        ストレスチェックの個人結果は、法令により閲覧できる者が限定されています。
      </p>
      <Link href="/" className="mt-6 inline-block text-brand-700 underline">
        ホームに戻る
      </Link>
    </main>
  );
}

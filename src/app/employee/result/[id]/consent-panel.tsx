"use client";

import { useState, useTransition } from "react";
import { requestInterview, setConsent } from "../../actions";

export function ConsentPanel({
  responseId,
  isHighStress,
  consent,
  consentAt,
  interviewRequested,
  interviewRequestedAt,
}: {
  responseId: string;
  isHighStress: boolean;
  consent: boolean;
  consentAt: string | null;
  interviewRequested: boolean;
  interviewRequestedAt: string | null;
}) {
  const [pending, start] = useTransition();
  const [confirmInterview, setConfirmInterview] = useState(false);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {isHighStress && (
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-2 ring-alert-100">
          <h3 className="font-bold">医師による面接指導の申出</h3>
          {interviewRequested ? (
            <p className="mt-2 text-sm text-gray-700">
              ✓ {interviewRequestedAt} に面接指導をお申し出いただきました。実施者から日程調整のご連絡をいたします。
            </p>
          ) : confirmInterview ? (
            <div className="mt-2 space-y-3 text-sm">
              <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
                面接指導を申し出ると、<b>ストレスチェックの結果が会社（事業者）に提供されることに同意したもの</b>とみなされます。よろしいですか？
              </p>
              <div className="flex gap-2">
                <button
                  disabled={pending}
                  onClick={() => start(() => requestInterview(responseId))}
                  className="rounded-lg bg-alert-600 px-4 py-2 font-semibold text-white disabled:opacity-60"
                >
                  {pending ? "送信中…" : "申し出る"}
                </button>
                <button onClick={() => setConfirmInterview(false)} className="rounded-lg px-4 py-2 ring-1 ring-gray-300">
                  キャンセル
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm text-gray-700">結果通知から 1 か月以内にお申し出ください。費用はかかりません。</p>
              <button onClick={() => setConfirmInterview(true)} className="mt-3 rounded-lg bg-alert-600 px-4 py-2 text-sm font-semibold text-white">
                面接指導を申し出る
              </button>
            </>
          )}
        </section>
      )}

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h3 className="font-bold">会社への結果提供の同意</h3>
        <p className="mt-2 text-sm text-gray-700">
          同意がない限り、あなたの結果が会社に提供されることはありません。同意はいつでも撤回できます。
          {interviewRequested && "（面接指導の申出により、結果提供に同意したものとみなされています）"}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${consent ? "bg-brand-50 text-brand-700" : "bg-gray-100 text-gray-600"}`}>
            {consent ? `同意済み（${consentAt}）` : "同意していません"}
          </span>
          <button
            disabled={pending}
            onClick={() => start(() => setConsent(responseId, !consent))}
            className="rounded-lg px-3 py-1.5 text-sm ring-1 ring-gray-300 hover:bg-gray-50 disabled:opacity-60"
          >
            {consent ? "同意を撤回する" : "結果の提供に同意する"}
          </button>
        </div>
      </section>
    </div>
  );
}

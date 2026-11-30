"use client";

import { useActionState, useRef, useEffect, type ReactNode } from "react";

type State = { ok?: boolean; error?: string; message?: string; detail?: string[] };

/** サーバーアクションを呼ぶ汎用フォーム。結果メッセージ・エラーを表示する。 */
export function ActionForm({
  action,
  children,
  submitLabel,
  className,
  resetOnSuccess = true,
}: {
  action: (state: State, fd: FormData) => Promise<State>;
  children: ReactNode;
  submitLabel: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={ref} action={formAction} className={className ?? "space-y-3"}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? "処理中…" : submitLabel}
        </button>
        {state.message && !state.error && <p className="text-sm text-brand-700">{state.message}</p>}
        {state.error && <p className="text-sm text-alert-600">{state.error}</p>}
      </div>
      {state.detail && state.detail.length > 0 && (
        <ul className="max-h-40 list-disc overflow-auto rounded-lg bg-amber-50 py-2 pl-8 pr-3 text-xs text-amber-900">
          {state.detail.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </form>
  );
}

export const inputClass =
  "mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

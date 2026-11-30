"use client";

import { useActionState, useEffect, useRef } from "react";
import { login, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  // デモアカウントボタン（サーバーコンポーネント側）のクリックでフォームに入力する
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>(".demo-fill");
      if (!btn || !emailRef.current || !pwRef.current) return;
      emailRef.current.value = btn.dataset.demoEmail ?? "";
      pwRef.current.value = "demo1234";
      emailRef.current.form?.requestSubmit();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium">メールアドレス</span>
        <input
          ref={emailRef}
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.email}
          className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
      </label>
      <label className="block">
        <span className="text-sm font-medium">パスワード</span>
        <input
          ref={pwRef}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg bg-alert-50 px-3 py-2 text-sm text-alert-700">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-brand-600 px-4 py-2.5 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "ログイン中…" : "ログイン"}
      </button>
    </form>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Section } from "@/lib/stresscheck/questions";
import { saveProgress, submitResponse } from "../../actions";

type Answers = Record<string, number>;
type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: Date } | { kind: "error"; message: string };

export function QuestionnaireForm({
  responseId,
  campaignName,
  sections,
  initialAnswers,
}: {
  responseId: string;
  campaignName: string;
  sections: Section[];
  initialAnswers: Answers;
}) {
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const total = useMemo(() => sections.reduce((n, s) => n + s.items.length, 0), [sections]);
  const answered = Object.keys(answers).length;

  // 再開時は最初の未回答項目を含むセクションから
  const [step, setStep] = useState(() => {
    const i = sections.findIndex((s) => s.items.some((it) => initialAnswers[it.id] === undefined));
    return i < 0 ? sections.length - 1 : i;
  });
  const [showMissing, setShowMissing] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, startSubmit] = useTransition();

  const dirty = useRef(false);
  const latest = useRef(answers);

  const flush = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    setSave({ kind: "saving" });
    try {
      const r = await saveProgress(responseId, latest.current);
      setSave(r.ok ? { kind: "saved", at: new Date(r.savedAt!) } : { kind: "error", message: r.error ?? "保存に失敗しました" });
    } catch {
      dirty.current = true;
      setSave({ kind: "error", message: "通信エラー：再接続後に自動で再保存します" });
    }
  }, [responseId]);

  // 回答変更から 1.2 秒後に自動保存
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(flush, 1200);
    return () => clearTimeout(t);
  }, [answers, flush]);

  // ページ離脱・タブ非表示時にも保存
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", flush);
    };
  }, [flush]);

  const section = sections[step];
  const missingHere = section.items.filter((it) => answers[it.id] === undefined);

  function choose(itemId: string, value: number, index: number) {
    dirty.current = true;
    const updated = { ...latest.current, [itemId]: value };
    latest.current = updated;
    setAnswers(updated);
    // 次の設問へスクロール（モバイルでの回答をスムーズに）
    const next = section.items[index + 1];
    if (next) {
      requestAnimationFrame(() => {
        const el = document.getElementById(`q-${next.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.bottom > window.innerHeight - 90) el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }
  }

  function go(delta: number) {
    if (delta > 0 && missingHere.length > 0) {
      setShowMissing(true);
      document.getElementById(`q-${missingHere[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    void flush();
    setShowMissing(false);
    setStep((s) => Math.min(sections.length - 1, Math.max(0, s + delta)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function trySubmit() {
    if (answered < total) {
      const firstMissingStep = sections.findIndex((s) => s.items.some((it) => answers[it.id] === undefined));
      setStep(firstMissingStep);
      setShowMissing(true);
      window.scrollTo({ top: 0 });
      return;
    }
    setConfirming(true);
  }

  function doSubmit() {
    setSubmitError(null);
    startSubmit(async () => {
      const r = await submitResponse(responseId, latest.current);
      if (r && !r.ok) {
        setSubmitError(r.error);
        setConfirming(false);
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl pb-28">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/employee" className="text-sm text-brand-700 hover:underline">
            ← 中断してホームへ（回答は保存されます）
          </Link>
          <h1 className="mt-1 text-lg font-bold">{campaignName}</h1>
        </div>
        <SaveIndicator state={save} />
      </div>

      {/* セクション進捗 */}
      <div className="sticky top-[57px] z-10 -mx-4 mb-4 border-b border-black/5 bg-[#f6f7f6]/95 px-4 py-3 backdrop-blur">
        <div className="mb-1.5 flex justify-between text-xs text-gray-600">
          <span>
            {step + 1} / {sections.length} ページ
          </span>
          <span className="tabular-nums">
            {answered} / {total} 問回答済み
          </span>
        </div>
        <div className="flex gap-1">
          {sections.map((s, i) => {
            const done = s.items.every((it) => answers[it.id] !== undefined);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  void flush();
                  setShowMissing(false);
                  setStep(i);
                }}
                aria-label={`${s.title} へ移動`}
                className={`h-2 flex-1 rounded-full ${i === step ? "bg-brand-600" : done ? "bg-brand-200" : "bg-gray-200"}`}
              />
            );
          })}
        </div>
      </div>

      <section>
        <h2 className="text-base font-bold sm:text-lg">{section.title}</h2>
        <p className="mt-1 text-sm text-gray-600">{section.instruction}</p>

        <ol className="mt-4 space-y-3">
          {section.items.map((item, idx) => {
            const group = section.groups?.find((g) => g.from === item.no);
            const missing = showMissing && answers[item.id] === undefined;
            return (
              <li key={item.id}>
                {group && <p className="mb-2 mt-5 rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-900">{group.label}</p>}
                <fieldset
                  id={`q-${item.id}`}
                  className={`scroll-mt-32 rounded-2xl bg-white p-4 shadow-sm ring-1 ${missing ? "ring-2 ring-alert-600" : "ring-black/5"}`}
                >
                  <legend className="sr-only">{item.text}</legend>
                  <p className="flex gap-2 text-[15px] font-medium leading-relaxed">
                    <span className="shrink-0 tabular-nums text-gray-400">{item.no}.</span>
                    <span>{item.text}</span>
                  </p>
                  {missing && <p className="mt-1 text-xs text-alert-600">回答してください</p>}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {section.options.map((label, oi) => {
                      const value = oi + 1;
                      const checked = answers[item.id] === value;
                      return (
                        <label
                          key={label}
                          className={`flex cursor-pointer items-center justify-center rounded-xl px-2 py-2.5 text-center text-sm ring-1 transition select-none ${
                            checked ? "bg-brand-600 font-semibold text-white ring-brand-600" : "bg-white text-gray-700 ring-gray-300 hover:bg-brand-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name={item.id}
                            value={value}
                            checked={checked}
                            onChange={() => choose(item.id, value, idx)}
                            className="sr-only"
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
      </section>

      {submitError && <p className="mt-4 rounded-lg bg-alert-50 px-3 py-2 text-sm text-alert-700">{submitError}</p>}

      {/* フッター操作 */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/5 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={step === 0}
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 ring-1 ring-gray-300 disabled:opacity-40"
          >
            戻る
          </button>
          <span className="hidden text-xs text-gray-500 sm:block">
            このページの未回答: {missingHere.length} 問
          </span>
          {step < sections.length - 1 ? (
            <button type="button" onClick={() => go(1)} className="rounded-lg bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
              次へ
            </button>
          ) : (
            <button type="button" onClick={trySubmit} className="rounded-lg bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
              回答を送信する
            </button>
          )}
        </div>
      </div>

      {confirming && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 px-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold">回答を送信しますか？</h3>
            <p className="mt-2 text-sm text-gray-600">送信後は回答内容を変更できません。送信すると、すぐに結果を確認できます。</p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="rounded-lg px-4 py-2 text-sm ring-1 ring-gray-300">
                見直す
              </button>
              <button
                type="button"
                onClick={doSubmit}
                disabled={submitting}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? "送信中…" : "送信する"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state.kind === "saving") return <span className="text-xs text-gray-500">保存中…</span>;
  if (state.kind === "saved")
    return (
      <span className="text-xs text-brand-700">
        ✓ 自動保存しました（{state.at.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}）
      </span>
    );
  if (state.kind === "error") return <span className="text-xs text-alert-600">{state.message}</span>;
  return <span className="text-xs text-gray-400">回答は自動で保存されます</span>;
}

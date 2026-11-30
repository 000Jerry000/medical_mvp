import { SECTIONS_57, type Section } from "./questions";
import { SECTIONS_80_EXTRA } from "./questions80";

export type QuestionnaireType = "BJSQ57" | "BJSQ80";

export function getSections(q: string): Section[] {
  return q === "BJSQ80" ? [...SECTIONS_57, ...SECTIONS_80_EXTRA] : SECTIONS_57;
}

export function allItemIds(q: string): string[] {
  return getSections(q).flatMap((s) => s.items.map((i) => i.id));
}

export function totalItems(q: string): number {
  return allItemIds(q).length;
}

export type Answers = Record<string, number>;

/** 回答の妥当性検証: 未知の項目・範囲外の値を除外して返す */
export function sanitizeAnswers(q: string, input: unknown): Answers {
  const ids = new Set(allItemIds(q));
  const out: Answers = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (!ids.has(k)) continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 4) out[k] = n;
  }
  return out;
}

export function isComplete(q: string, a: Answers): boolean {
  return allItemIds(q).every((id) => a[id] !== undefined);
}

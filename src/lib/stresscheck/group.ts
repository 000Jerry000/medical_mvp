/**
 * 集団分析 — 仕事のストレス判定図
 *
 * 準拠資料:
 *  - 東京大学 仕事のストレス判定図 技術資料（計算式・全国平均）
 *  - 東京医科大学 ストレス判定図プログラム（DATA シートの全国平均・係数、セル式、VBA）
 *  - 厚生労働省版ストレスチェック実施プログラム 出力例（男女用: 量-ｺﾝﾄﾛｰﾙ 99, 職場の支援 148, 総合 146）
 *  - [MAN] p.86: 男女を区別しない場合は男性の判定図を使用
 *
 * 計算手順（実施プログラムと同一の丸め順序）:
 *  1. 各尺度の集団平均を小数第1位に丸める（VBA Round = 偶数丸め）
 *  2. 健康リスク A = INT(min(100·exp(α(量−A0) + β(ｺﾝﾄﾛｰﾙ−B0)), 250))
 *     健康リスク B = INT(min(100·exp(γ(上司−C0) + δ(同僚−D0)), 250))
 *  3. 総合健康リスク = INT(A × B / 100)（切り捨て済みの A, B を使用）
 */
import type { Answers } from "./questionnaires";
import type { Sex } from "./scoring";

export type ChartKind = "MIXED" | "MALE" | "FEMALE";

export const CHART_CONSTANTS: Record<Sex, { quantity: number; control: number; supervisor: number; coworker: number; alpha: number; beta: number; gamma: number; delta: number }> = {
  MALE: { quantity: 8.7, control: 7.9, supervisor: 7.5, coworker: 8.1, alpha: 0.0764, beta: -0.0889, gamma: -0.0971, delta: -0.0971 },
  FEMALE: { quantity: 7.9, control: 7.2, supervisor: 6.6, coworker: 8.2, alpha: 0.048, beta: -0.056, gamma: -0.0971, delta: -0.0971 },
};

/** 個人の判定図用 4 尺度（いずれも 3〜12 点） */
export function chartScales(a: Answers) {
  return {
    quantity: 15 - (a.A1 + a.A2 + a.A3), // 仕事の量的負担（高いほど負担大）
    control: 15 - (a.A8 + a.A9 + a.A10), // 仕事のコントロール（高いほど良好）
    supervisor: 15 - (a.C1 + a.C4 + a.C7), // 上司の支援
    coworker: 15 - (a.C2 + a.C5 + a.C8), // 同僚の支援
  };
}

/**
 * 整数合計 / 人数 を小数第1位へ偶数丸め（浮動小数点誤差を避けるため整数演算で行う）。
 * 戻り値は「10倍した整数」。
 */
export function roundMeanTenthsHalfEven(sum: number, count: number): number {
  const num = sum * 10;
  const q = Math.floor(num / count);
  const r = num - q * count; // 0 <= r < count
  if (2 * r > count) return q + 1;
  if (2 * r < count) return q;
  return q % 2 === 0 ? q : q + 1;
}

export type JudgmentChart = {
  kind: ChartKind;
  n: number;
  means: { quantity: number; control: number; supervisor: number; coworker: number };
  national: { quantity: number; control: number; supervisor: number; coworker: number };
  riskQuantityControl: number;
  riskSupport: number;
  riskTotal: number;
};

export function computeRisks(
  means: JudgmentChart["means"],
  constSex: Sex,
): { riskQuantityControl: number; riskSupport: number; riskTotal: number } {
  const k = CHART_CONSTANTS[constSex];
  const a = Math.trunc(Math.min(Math.exp(k.alpha * (means.quantity - k.quantity) + k.beta * (means.control - k.control)) * 100, 250));
  const b = Math.trunc(Math.min(Math.exp(k.gamma * (means.supervisor - k.supervisor) + k.delta * (means.coworker - k.coworker)) * 100, 250));
  return { riskQuantityControl: a, riskSupport: b, riskTotal: Math.trunc((a * b) / 100) };
}

/**
 * 判定図を算出。kind = MIXED は男女全員を男性の判定図で評価、MALE / FEMALE はその性別のみ。
 */
export function judgmentChart(members: { sex: Sex; answers: Answers }[], kind: ChartKind = "MIXED"): JudgmentChart | null {
  const target = kind === "MIXED" ? members : members.filter((m) => m.sex === kind);
  if (target.length === 0) return null;
  const sums = { quantity: 0, control: 0, supervisor: 0, coworker: 0 };
  for (const m of target) {
    const s = chartScales(m.answers);
    sums.quantity += s.quantity;
    sums.control += s.control;
    sums.supervisor += s.supervisor;
    sums.coworker += s.coworker;
  }
  const r = (x: number) => roundMeanTenthsHalfEven(x, target.length) / 10;
  const means = { quantity: r(sums.quantity), control: r(sums.control), supervisor: r(sums.supervisor), coworker: r(sums.coworker) };
  const constSex: Sex = kind === "FEMALE" ? "FEMALE" : "MALE";
  const k = CHART_CONSTANTS[constSex];
  return {
    kind,
    n: target.length,
    means,
    national: { quantity: k.quantity, control: k.control, supervisor: k.supervisor, coworker: k.coworker },
    ...computeRisks(means, constSex),
  };
}

/** 判定図の等リスク線を描くための関数: 指定リスク値となる y（縦軸）を x（横軸）から求める */
export function isoRiskQuantityControl(risk: number, control: number, constSex: Sex): number {
  // risk = 100·exp(α(q−Q0) + β(c−C0))  →  q = Q0 + (ln(risk/100) − β(c−C0)) / α
  const k = CHART_CONSTANTS[constSex];
  return k.quantity + (Math.log(risk / 100) - k.beta * (control - k.control)) / k.alpha;
}

export function isoRiskSupport(risk: number, supervisor: number, constSex: Sex): number {
  // risk = 100·exp(γ(s−S0) + δ(w−W0))  →  w = W0 + (ln(risk/100) − γ(s−S0)) / δ
  const k = CHART_CONSTANTS[constSex];
  return k.coworker + (Math.log(risk / 100) - k.gamma * (supervisor - k.supervisor)) / k.delta;
}

/**
 * 職業性ストレス簡易調査票（57項目）の個人採点・高ストレス者判定
 *
 * 準拠資料:
 *  [MAN] 厚生労働省「労働安全衛生法に基づくストレスチェック制度実施マニュアル」
 *        p.40 素点換算表 / p.43-44 評価基準の設定例 / 巻末資料④ p.176-182 計算例
 *  [PRG] 厚生労働省版ストレスチェック実施プログラム 操作マニュアル p.77（逆転項目）
 *
 * 80項目版でも、高ストレス者の判定・個人プロフィールは 57 項目（A〜D）のみで行う
 * （追加 23 項目は組織レベル評価用。scoring80.ts を参照）。
 *
 * 回答値はすべて調査票の印刷番号 1〜4。
 */
import type { Answers } from "./questionnaires";

export type Sex = "MALE" | "FEMALE";
export type HighStressMethod = "SUM" | "CONVERTED";

// ---------------------------------------------------------------------------
// 1. 合計点数を使う方法（評価基準の例その１）
// ---------------------------------------------------------------------------

/** 「点数が低いほどストレスが高い」ため 1⇒4, 2⇒3… に置き換える項目 [MAN p.178][PRG p.77] */
const REVERSED_FOR_SUM = new Set([
  "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A11", "A12", "A13", "A15",
  "B1", "B2", "B3",
]);

const range = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

const A_ITEMS = range("A", 1, 17);
const B_ITEMS = range("B", 1, 29);
const C_ITEMS = range("C", 1, 9);

/** 置き換え後の点数（ストレスが高い方を 4 点、低い方を 1 点） */
export function stressPoint(itemId: string, answer: number): number {
  return REVERSED_FOR_SUM.has(itemId) ? 5 - answer : answer;
}

function areaSum(a: Answers, ids: string[]): number {
  return ids.reduce((s, id) => s + stressPoint(id, req(a, id)), 0);
}

function req(a: Answers, id: string): number {
  const v = a[id];
  if (!Number.isInteger(v) || v < 1 || v > 4) throw new Error(`回答が不正です: ${id}=${v}`);
  return v;
}

export const SUM_CRITERIA = { bMin: 77, acMin: 76, bMinWithAc: 63 } as const;

// ---------------------------------------------------------------------------
// 2. 素点換算表を使う方法（評価基準の例その２）
// ---------------------------------------------------------------------------

/** 5 列（低い/少い, やや低い/少い, 普通, やや高い/多い, 高い/多い）の素点範囲。null はその列が存在しない。 */
type Cols = [Rng, Rng, Rng, Rng, Rng];
type Rng = [number, number] | null;

export type ScaleKey =
  | "workloadQuantity" | "workloadQuality" | "physicalLoad" | "interpersonal" | "environment"
  | "control" | "skillUse" | "jobFit" | "worthwhile"
  | "vigor" | "irritability" | "fatigue" | "anxiety" | "depression" | "somatic"
  | "supervisorSupport" | "coworkerSupport" | "familySupport"
  | "satisfaction";

export type ScaleDef = {
  key: ScaleKey;
  name: string;
  area: "A" | "B" | "C" | "D";
  formula: string;
  /** ★ 尺度: 素点が高いほど良好（評価点 = 列番号）。それ以外は 評価点 = 6 − 列番号 */
  positive: boolean;
  raw: (a: Answers) => number;
  table: Record<Sex, Cols>;
};

const g = (a: Answers, ...ids: string[]) => ids.reduce((s, id) => s + req(a, id), 0);
const same = (c: Cols): Record<Sex, Cols> => ({ MALE: c, FEMALE: c });

/** 素点換算表 [MAN p.40]（男性・女性） */
export const SCALES: ScaleDef[] = [
  {
    key: "workloadQuantity", name: "心理的な仕事の負担（量）", area: "A", formula: "15−(A1+A2+A3)", positive: false,
    raw: (a) => 15 - g(a, "A1", "A2", "A3"),
    table: { MALE: [[3, 5], [6, 7], [8, 9], [10, 11], [12, 12]], FEMALE: [[3, 4], [5, 6], [7, 9], [10, 11], [12, 12]] },
  },
  {
    key: "workloadQuality", name: "心理的な仕事の負担（質）", area: "A", formula: "15−(A4+A5+A6)", positive: false,
    raw: (a) => 15 - g(a, "A4", "A5", "A6"),
    table: { MALE: [[3, 5], [6, 7], [8, 9], [10, 11], [12, 12]], FEMALE: [[3, 4], [5, 6], [7, 8], [9, 10], [11, 12]] },
  },
  {
    key: "physicalLoad", name: "自覚的な身体的負担度", area: "A", formula: "5−A7", positive: false,
    raw: (a) => 5 - g(a, "A7"),
    table: same([null, [1, 1], [2, 2], [3, 3], [4, 4]]),
  },
  {
    key: "interpersonal", name: "職場の対人関係でのストレス", area: "A", formula: "10−(A12+A13)+A14", positive: false,
    raw: (a) => 10 - g(a, "A12", "A13") + g(a, "A14"),
    table: same([[3, 3], [4, 5], [6, 7], [8, 9], [10, 12]]),
  },
  {
    key: "environment", name: "職場環境によるストレス", area: "A", formula: "5−A15", positive: false,
    raw: (a) => 5 - g(a, "A15"),
    table: { MALE: [null, [1, 1], [2, 2], [3, 3], [4, 4]], FEMALE: [[1, 1], null, [2, 2], [3, 3], [4, 4]] },
  },
  {
    key: "control", name: "仕事のコントロール度", area: "A", formula: "15−(A8+A9+A10)", positive: true,
    raw: (a) => 15 - g(a, "A8", "A9", "A10"),
    table: { MALE: [[3, 4], [5, 6], [7, 8], [9, 10], [11, 12]], FEMALE: [[3, 3], [4, 5], [6, 8], [9, 10], [11, 12]] },
  },
  {
    key: "skillUse", name: "技能の活用度", area: "A", formula: "A11", positive: true,
    raw: (a) => g(a, "A11"),
    table: same([[1, 1], [2, 2], [3, 3], [4, 4], null]),
  },
  {
    key: "jobFit", name: "仕事の適性度", area: "A", formula: "5−A16", positive: true,
    raw: (a) => 5 - g(a, "A16"),
    table: same([[1, 1], [2, 2], [3, 3], null, [4, 4]]),
  },
  {
    key: "worthwhile", name: "働きがい", area: "A", formula: "5−A17", positive: true,
    raw: (a) => 5 - g(a, "A17"),
    table: same([[1, 1], [2, 2], [3, 3], null, [4, 4]]),
  },
  {
    key: "vigor", name: "活気", area: "B", formula: "B1+B2+B3", positive: true,
    raw: (a) => g(a, "B1", "B2", "B3"),
    table: same([[3, 3], [4, 5], [6, 7], [8, 9], [10, 12]]),
  },
  {
    key: "irritability", name: "イライラ感", area: "B", formula: "B4+B5+B6", positive: false,
    raw: (a) => g(a, "B4", "B5", "B6"),
    table: { MALE: [[3, 3], [4, 5], [6, 7], [8, 9], [10, 12]], FEMALE: [[3, 3], [4, 5], [6, 8], [9, 10], [11, 12]] },
  },
  {
    key: "fatigue", name: "疲労感", area: "B", formula: "B7+B8+B9", positive: false,
    raw: (a) => g(a, "B7", "B8", "B9"),
    table: { MALE: [[3, 3], [4, 4], [5, 7], [8, 10], [11, 12]], FEMALE: [[3, 3], [4, 5], [6, 8], [9, 11], [12, 12]] },
  },
  {
    key: "anxiety", name: "不安感", area: "B", formula: "B10+B11+B12", positive: false,
    raw: (a) => g(a, "B10", "B11", "B12"),
    table: { MALE: [[3, 3], [4, 4], [5, 7], [8, 9], [10, 12]], FEMALE: [[3, 3], [4, 4], [5, 7], [8, 10], [11, 12]] },
  },
  {
    key: "depression", name: "抑うつ感", area: "B", formula: "B13〜B18 の合計", positive: false,
    raw: (a) => g(a, ...range("B", 13, 18)),
    table: { MALE: [[6, 6], [7, 8], [9, 12], [13, 16], [17, 24]], FEMALE: [[6, 6], [7, 8], [9, 12], [13, 17], [18, 24]] },
  },
  {
    key: "somatic", name: "身体愁訴", area: "B", formula: "B19〜B29 の合計", positive: false,
    raw: (a) => g(a, ...range("B", 19, 29)),
    table: { MALE: [[11, 11], [12, 15], [16, 21], [22, 26], [27, 44]], FEMALE: [[11, 13], [14, 17], [18, 23], [24, 29], [30, 44]] },
  },
  {
    key: "supervisorSupport", name: "上司からのサポート", area: "C", formula: "15−(C1+C4+C7)", positive: true,
    raw: (a) => 15 - g(a, "C1", "C4", "C7"),
    table: { MALE: [[3, 4], [5, 6], [7, 8], [9, 10], [11, 12]], FEMALE: [[3, 3], [4, 5], [6, 7], [8, 10], [11, 12]] },
  },
  {
    key: "coworkerSupport", name: "同僚からのサポート", area: "C", formula: "15−(C2+C5+C8)", positive: true,
    raw: (a) => 15 - g(a, "C2", "C5", "C8"),
    table: same([[3, 5], [6, 7], [8, 9], [10, 11], [12, 12]]),
  },
  {
    key: "familySupport", name: "家族・友人からのサポート", area: "C", formula: "15−(C3+C6+C9)", positive: true,
    raw: (a) => 15 - g(a, "C3", "C6", "C9"),
    table: same([[3, 6], [7, 8], [9, 9], [10, 11], [12, 12]]),
  },
  {
    key: "satisfaction", name: "仕事や生活の満足度", area: "D", formula: "10−(D1+D2)", positive: true,
    raw: (a) => 10 - g(a, "D1", "D2"),
    table: same([[2, 3], [4, 4], [5, 6], [7, 7], [8, 8]]),
  },
];

export const COLUMN_LABELS = ["低い／少い", "やや低い／少い", "普通", "やや高い／多い", "高い／多い"] as const;

/** 素点 → 列番号（1〜5） */
export function columnOf(def: ScaleDef, sex: Sex, raw: number): number {
  const cols = def.table[sex];
  const idx = cols.findIndex((r) => r !== null && raw >= r[0] && raw <= r[1]);
  if (idx < 0) throw new Error(`素点換算表の範囲外: ${def.key}=${raw}`);
  return idx + 1;
}

/** 列番号 → 評価点（1 = ストレス高い ／ 5 = ストレス低い） [MAN p.181-182] */
export function evalPoint(def: ScaleDef, column: number): number {
  return def.positive ? column : 6 - column;
}

export const CONVERTED_CRITERIA = { bMax: 12, acMax: 26, bMaxWithAc: 17 } as const;

// ---------------------------------------------------------------------------
// 個人結果
// ---------------------------------------------------------------------------

export type ScaleScore = {
  key: ScaleKey;
  name: string;
  area: ScaleDef["area"];
  raw: number;
  column: number;
  columnLabel: string;
  point: number;
};

export type IndividualResult = {
  version: 1;
  questionnaire: string;
  sex: Sex;
  /** 合計点数（置き換え後, 高いほどストレス高） */
  sum: { A: number; B: number; C: number };
  /** 素点換算表による評価点合計（低いほどストレス高）。満足度は含まない */
  converted: { A: number; B: number; C: number };
  scales: ScaleScore[];
  highStress: {
    method: HighStressMethod;
    isHighStress: boolean;
    /** 判定根拠（㋐ / ㋑） */
    reasons: ("REACTION" | "CAUSE_AND_REACTION")[];
    bySum: boolean;
    byConverted: boolean;
  };
};

export function scoreScales(a: Answers, sex: Sex): ScaleScore[] {
  return SCALES.map((def) => {
    const raw = def.raw(a);
    const column = columnOf(def, sex, raw);
    return { key: def.key, name: def.name, area: def.area, raw, column, columnLabel: COLUMN_LABELS[column - 1], point: evalPoint(def, column) };
  });
}

export function judgeBySum(s: { A: number; B: number; C: number }) {
  const r1 = s.B >= SUM_CRITERIA.bMin;
  const r2 = s.A + s.C >= SUM_CRITERIA.acMin && s.B >= SUM_CRITERIA.bMinWithAc;
  return { isHigh: r1 || r2, r1, r2 };
}

export function judgeByConverted(c: { A: number; B: number; C: number }) {
  const r1 = c.B <= CONVERTED_CRITERIA.bMax;
  const r2 = c.A + c.C <= CONVERTED_CRITERIA.acMax && c.B <= CONVERTED_CRITERIA.bMaxWithAc;
  return { isHigh: r1 || r2, r1, r2 };
}

export function scoreResponse(questionnaire: string, a: Answers, sex: Sex, method: HighStressMethod = "SUM"): IndividualResult {
  const sum = { A: areaSum(a, A_ITEMS), B: areaSum(a, B_ITEMS), C: areaSum(a, C_ITEMS) };
  const scales = scoreScales(a, sex);
  const pts = (area: string) => scales.filter((s) => s.area === area).reduce((n, s) => n + s.point, 0);
  const converted = { A: pts("A"), B: pts("B"), C: pts("C") };

  const js = judgeBySum(sum);
  const jc = judgeByConverted(converted);
  const chosen = method === "SUM" ? js : jc;
  const reasons: IndividualResult["highStress"]["reasons"] = [];
  if (chosen.r1) reasons.push("REACTION");
  if (chosen.r2) reasons.push("CAUSE_AND_REACTION");

  return {
    version: 1,
    questionnaire,
    sex,
    sum,
    converted,
    scales,
    highStress: { method, isHighStress: chosen.isHigh, reasons, bySum: js.isHigh, byConverted: jc.isHigh },
  };
}

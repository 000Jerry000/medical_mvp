import { describe, expect, it } from "vitest";
import { SCALES, columnOf, judgeByConverted, judgeBySum, scoreResponse, type Sex } from "./scoring";
import { computeRisks, judgmentChart, roundMeanTenthsHalfEven } from "./group";
import { groupNewScales, NEW_SCALES } from "./scoring80";
import { allItemIds, sanitizeAnswers, isComplete } from "./questionnaires";
import type { Answers } from "./questionnaires";

const toAnswers = (prefix: string, values: number[]): Answers =>
  Object.fromEntries(values.map((v, i) => [`${prefix}${i + 1}`, v]));

/**
 * 実施マニュアル 巻末資料④ の「職業性ストレス簡易調査票の回答例」（p.179-180）。
 * D 領域は回答例に記載がないため任意の値（判定に影響しない）。
 */
const MANUAL_EXAMPLE: Answers = {
  ...toAnswers("A", [1, 1, 2, 3, 3, 1, 4, 4, 3, 3, 2, 3, 2, 4, 3, 3, 4]),
  ...toAnswers("B", [1, 1, 1, 2, 3, 3, 4, 4, 4, 3, 3, 4, 4, 4, 3, 3, 2, 2, 2, 2, 3, 4, 3, 4, 2, 3, 3, 3, 3]),
  ...toAnswers("C", [4, 3, 3, 4, 3, 4, 4, 3, 3]),
  ...toAnswers("D", [2, 2]),
};

describe("合計点数を使う方法（マニュアル p.179 計算例）", () => {
  it("領域 A=51, B=92, C=31 となり高ストレスと判定される", () => {
    const r = scoreResponse("BJSQ57", MANUAL_EXAMPLE, "MALE", "SUM");
    expect(r.sum).toEqual({ A: 51, B: 92, C: 31 });
    expect(r.highStress.isHighStress).toBe(true);
    expect(r.highStress.reasons).toEqual(["REACTION", "CAUSE_AND_REACTION"]);
  });

  it("判定基準の境界値", () => {
    expect(judgeBySum({ A: 17, B: 77, C: 9 }).isHigh).toBe(true);
    expect(judgeBySum({ A: 17, B: 76, C: 9 }).isHigh).toBe(false);
    expect(judgeBySum({ A: 40, B: 63, C: 36 }).isHigh).toBe(true); // A+C=76, B=63
    expect(judgeBySum({ A: 39, B: 63, C: 36 }).isHigh).toBe(false); // A+C=75
    expect(judgeBySum({ A: 40, B: 62, C: 36 }).isHigh).toBe(false); // B=62
  });
});

describe("素点換算表を使う方法（マニュアル p.182 計算例・男性）", () => {
  it("尺度ごとの評価点がマニュアルの記載と一致する", () => {
    const r = scoreResponse("BJSQ57", MANUAL_EXAMPLE, "MALE", "CONVERTED");
    const pts = Object.fromEntries(r.scales.map((s) => [s.key, s.point]));
    expect(pts).toMatchObject({
      workloadQuantity: 2, workloadQuality: 3, physicalLoad: 4, interpersonal: 2, environment: 3,
      control: 2, skillUse: 2, jobFit: 2, worthwhile: 1,
      vigor: 1, irritability: 2, fatigue: 1, anxiety: 1, depression: 1, somatic: 1,
      supervisorSupport: 1, coworkerSupport: 2, familySupport: 1,
    });
  });

  it("領域 A=21, B=7, C=4（A+C=25）となり高ストレスと判定される", () => {
    const r = scoreResponse("BJSQ57", MANUAL_EXAMPLE, "MALE", "CONVERTED");
    expect(r.converted).toEqual({ A: 21, B: 7, C: 4 });
    expect(r.highStress.isHighStress).toBe(true);
  });

  it("判定基準の境界値", () => {
    expect(judgeByConverted({ A: 40, B: 12, C: 15 }).isHigh).toBe(true);
    expect(judgeByConverted({ A: 40, B: 13, C: 15 }).isHigh).toBe(false);
    expect(judgeByConverted({ A: 20, B: 17, C: 6 }).isHigh).toBe(true); // A+C=26, B=17
    expect(judgeByConverted({ A: 21, B: 17, C: 6 }).isHigh).toBe(false); // A+C=27
    expect(judgeByConverted({ A: 20, B: 18, C: 6 }).isHigh).toBe(false);
  });

  it("女性の職場環境によるストレス: 素点1は「低い」列（評価点5）", () => {
    const env = SCALES.find((s) => s.key === "environment")!;
    expect(columnOf(env, "FEMALE", 1)).toBe(1);
    expect(columnOf(env, "MALE", 1)).toBe(2);
  });

  it.each<Sex>(["MALE", "FEMALE"])("素点換算表は理論上の全素点を重複なく網羅している（%s）", (sex) => {
    // 各尺度の理論範囲
    const ranges: Record<string, [number, number]> = {
      workloadQuantity: [3, 12], workloadQuality: [3, 12], physicalLoad: [1, 4], interpersonal: [3, 12], environment: [1, 4],
      control: [3, 12], skillUse: [1, 4], jobFit: [1, 4], worthwhile: [1, 4], vigor: [3, 12], irritability: [3, 12],
      fatigue: [3, 12], anxiety: [3, 12], depression: [6, 24], somatic: [11, 44], supervisorSupport: [3, 12],
      coworkerSupport: [3, 12], familySupport: [3, 12], satisfaction: [2, 8],
    };
    for (const def of SCALES) {
      const [lo, hi] = ranges[def.key];
      for (let raw = lo; raw <= hi; raw++) {
        const hits = def.table[sex].filter((r) => r && raw >= r[0] && raw <= r[1]).length;
        expect(hits, `${def.key} raw=${raw}`).toBe(1);
      }
    }
  });
});

describe("仕事のストレス判定図", () => {
  it("厚労省版実施プログラム出力例（男女用: 量10.5 / ｺﾝﾄﾛｰﾙ9.5 / 上司5.5 / 同僚6.0）→ 99 / 148 / 146", () => {
    expect(computeRisks({ quantity: 10.5, control: 9.5, supervisor: 5.5, coworker: 6.0 }, "MALE")).toEqual({
      riskQuantityControl: 99,
      riskSupport: 148,
      riskTotal: 146,
    });
  });

  it("全国平均と同じ集団は健康リスク 100", () => {
    expect(computeRisks({ quantity: 8.7, control: 7.9, supervisor: 7.5, coworker: 8.1 }, "MALE")).toEqual({
      riskQuantityControl: 100,
      riskSupport: 100,
      riskTotal: 100,
    });
  });

  it("集団平均は小数第1位へ偶数丸め（VBA Round 互換）", () => {
    expect(roundMeanTenthsHalfEven(171, 20)).toBe(86); // 8.55 → 8.6
    expect(roundMeanTenthsHalfEven(173, 20)).toBe(86); // 8.65 → 8.6
    expect(roundMeanTenthsHalfEven(25, 3)).toBe(83); // 8.333 → 8.3
    expect(roundMeanTenthsHalfEven(26, 3)).toBe(87); // 8.667 → 8.7
  });

  it("リスクの上限は 250", () => {
    expect(computeRisks({ quantity: 12, control: 3, supervisor: 3, coworker: 3 }, "MALE").riskSupport).toBeLessThanOrEqual(250);
  });

  it("男女混合集団は男性の判定図で評価する", () => {
    const m = { sex: "FEMALE" as const, answers: MANUAL_EXAMPLE };
    const mixed = judgmentChart([m, m], "MIXED")!;
    expect(mixed.national.quantity).toBe(8.7);
    const female = judgmentChart([m, m], "FEMALE")!;
    expect(female.national.quantity).toBe(7.9);
    expect(judgmentChart([m], "MALE")).toBeNull();
  });
});

describe("80項目版（新職業性ストレス簡易調査票）", () => {
  it("追加23項目を含めて80項目", () => {
    expect(allItemIds("BJSQ80")).toHaveLength(80);
    expect(allItemIds("BJSQ57")).toHaveLength(57);
  });

  it("すべての尺度は 1〜4 点で、望ましい回答ほど高得点", () => {
    // 望ましい回答: 「そうだ」が望ましくない項目は 4、望ましい項目は 1
    const good: Answers = { ...MANUAL_EXAMPLE };
    const desirableIsSoda = ["E3", "E4", "F1", "F2", "F4", "F5", "F6", "F7", "G1", "G2", "G3", "G4", "G5", "G6", "G8", "H2", "H3", "H4"];
    for (const id of allItemIds("BJSQ80").filter((x) => /^[EFGH]/.test(x))) good[id] = desirableIsSoda.includes(id) ? 1 : 4;
    const scores = groupNewScales([good]).filter((s) => !s.composite);
    expect(scores).toHaveLength(NEW_SCALES.filter((d) => !d.composite).length);
    for (const s of scores) expect(s.mean, s.name).toBe(4);
  });

  it("偏差値 = 50 + 10 × (平均 − 全国平均) / SD", () => {
    const def = NEW_SCALES.find((d) => d.key === "harassment")!;
    const a: Answers = { ...MANUAL_EXAMPLE, H1: 4 };
    for (const id of allItemIds("BJSQ80").filter((x) => /^[EFGH]/.test(x) && x !== "H1")) a[id] = 2;
    const s = groupNewScales([a]).find((x) => x.key === "harassment")!;
    expect(s.tScore).toBeCloseTo(50 + (10 * (4 - def.norms.ALL.mean)) / def.norms.ALL.sd, 10);
  });
});

describe("回答データの検証", () => {
  it("未知の項目・範囲外の値は除外される", () => {
    const a = sanitizeAnswers("BJSQ57", { A1: 1, A2: 5, Z9: 1, B1: "3", E1: 2 });
    expect(a).toEqual({ A1: 1, B1: 3 });
    expect(isComplete("BJSQ57", MANUAL_EXAMPLE)).toBe(true);
    expect(isComplete("BJSQ80", MANUAL_EXAMPLE)).toBe(false);
  });
});

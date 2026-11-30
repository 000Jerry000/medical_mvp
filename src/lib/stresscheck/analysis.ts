/**
 * 集団分析の組み立て（純粋関数）。個人を特定できる情報は出力に含めない。
 */
import type { Answers } from "./questionnaires";
import { SCALES, type ScaleKey, type Sex, scoreScales } from "./scoring";
import { judgmentChart, type JudgmentChart } from "./group";
import { groupNewScales, type NewScaleGroupScore } from "./scoring80";
import { MIN_GROUP_SIZE } from "../constants";

export type Member = { sex: Sex; department: string | null; answers: Answers; isHighStress: boolean };

export type GroupResult = {
  label: string;
  n: number;
  suppressed: boolean; // 10人未満
  highStress: number;
  charts: { MIXED: JudgmentChart | null; MALE: JudgmentChart | null; FEMALE: JudgmentChart | null };
  scaleMeans: { key: ScaleKey; name: string; area: string; mean: number }[];
  newScales: NewScaleGroupScore[];
};

export function analyzeGroup(label: string, members: Member[], questionnaire: string): GroupResult {
  const n = members.length;
  const suppressed = n < MIN_GROUP_SIZE;
  const scaleSums = new Map<ScaleKey, number>();
  for (const m of members) {
    for (const s of scoreScales(m.answers, m.sex)) scaleSums.set(s.key, (scaleSums.get(s.key) ?? 0) + s.point);
  }
  const males = members.filter((m) => m.sex === "MALE");
  const females = members.filter((m) => m.sex === "FEMALE");
  return {
    label,
    n,
    suppressed,
    highStress: members.filter((m) => m.isHighStress).length,
    charts: {
      MIXED: judgmentChart(members, "MIXED"),
      MALE: males.length >= MIN_GROUP_SIZE ? judgmentChart(members, "MALE") : null,
      FEMALE: females.length >= MIN_GROUP_SIZE ? judgmentChart(members, "FEMALE") : null,
    },
    scaleMeans: n
      ? SCALES.map((d) => ({ key: d.key, name: d.name, area: d.area, mean: (scaleSums.get(d.key) ?? 0) / n }))
      : [],
    newScales: questionnaire === "BJSQ80" ? groupNewScales(members.map((m) => m.answers)) : [],
  };
}

export function analyzeCompany(members: Member[], questionnaire: string) {
  const overall = analyzeGroup("事業場全体", members, questionnaire);
  const depts = [...new Set(members.map((m) => m.department ?? "（部署未設定）"))].sort();
  const byDept = depts.map((d) =>
    analyzeGroup(d, members.filter((m) => (m.department ?? "（部署未設定）") === d), questionnaire),
  );
  return { overall, byDept };
}

/**
 * 新職業性ストレス簡易調査票（80項目版）の尺度得点 — 組織（集団）レベル評価用
 *
 * 準拠資料:
 *  - 厚生労働省こころの耳「新職業性ストレス簡易調査票（80項目）得点計算法」
 *    https://kokoro.mhlw.go.jp/etc/pdf/stress-check_80_total.pdf
 *    「どの尺度についても、尺度得点は、高得点が望ましい状態を示すように点数を変換」（1〜4点）
 *  - 全国標準値: 令和5-6年度 労災疾病臨床研究（研究代表者 堤明純, 北里大学）
 *    「新BJSQ（80項目版）偏差値・効果量変換値 自動計算表」N=1,637,642
 *    偏差値 = 50 + 10 × (集団平均 − 全国平均) / 全国標準偏差
 *
 * 新職業性ストレス簡易調査票は組織レベル（事業場・部署）での評価を主目的としており、
 * 個人向けの判定基準は公表されていない。このため本システムでは集団分析でのみ用い、
 * 高ストレス者判定には使用しない（判定は 57 項目部分で行う）。
 */
import type { Answers } from "./questionnaires";
import type { Sex } from "./scoring";

type Norm = { mean: number; sd: number };
type Norms = { ALL: Norm; MALE: Norm; FEMALE: Norm };

export type NewScaleDef = {
  key: string;
  name: string;
  domain: "仕事の負担" | "作業レベル資源" | "部署レベル資源" | "事業場レベル資源" | "アウトカム" | "合計";
  composite?: boolean;
  score: (a: Answers) => number;
  norms: Norms;
};

const v = (a: Answers, id: string) => {
  const x = a[id];
  if (!Number.isInteger(x) || x < 1 || x > 4) throw new Error(`回答が不正です: ${id}`);
  return x;
};
/** 回答そのまま（そうだ=1点）: 「そうだ」が望ましくない項目 */
const asIs = (a: Answers, id: string) => v(a, id);
/** 逆転（そうだ=4点）: 「そうだ」が望ましい項目 */
const rev = (a: Answers, id: string) => 5 - v(a, id);
const avg = (...xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const n = (mean: number, sd: number): Norm => ({ mean, sd });

// ---- 57 項目部分（新方式の向き: 高得点 = 良好）。合計尺度の算出に使用 ----
const core = {
  quantity: (a: Answers) => avg(asIs(a, "A1"), asIs(a, "A2"), asIs(a, "A3")),
  quality: (a: Answers) => avg(asIs(a, "A4"), asIs(a, "A5"), asIs(a, "A6")),
  physical: (a: Answers) => asIs(a, "A7"),
  interpersonal: (a: Answers) => avg(asIs(a, "A12"), asIs(a, "A13"), rev(a, "A14")),
  environment: (a: Answers) => asIs(a, "A15"),
  control: (a: Answers) => avg(rev(a, "A8"), rev(a, "A9"), rev(a, "A10")),
  skill: (a: Answers) => asIs(a, "A11"),
  fit: (a: Answers) => rev(a, "A16"),
  meaning: (a: Answers) => rev(a, "A17"),
  supervisor: (a: Answers) => avg(rev(a, "C1"), rev(a, "C4"), rev(a, "C7")),
  coworker: (a: Answers) => avg(rev(a, "C2"), rev(a, "C5"), rev(a, "C8")),
};

// ---- 追加 23 項目の尺度 ----
const extra = {
  emotional: (a: Answers) => asIs(a, "E1"),
  roleConflict: (a: Answers) => asIs(a, "E2"),
  roleClarity: (a: Answers) => rev(a, "E3"),
  growth: (a: Answers) => rev(a, "E4"),
  monetary: (a: Answers) => rev(a, "F1"),
  esteem: (a: Answers) => rev(a, "F2"),
  security: (a: Answers) => asIs(a, "F3"),
  leadership: (a: Answers) => rev(a, "F4"),
  fairSupervisor: (a: Answers) => rev(a, "F5"),
  praise: (a: Answers) => rev(a, "F6"),
  failure: (a: Answers) => rev(a, "F7"),
  trust: (a: Answers) => rev(a, "G1"),
  change: (a: Answers) => rev(a, "G2"),
  respect: (a: Answers) => rev(a, "G3"),
  fairAppraisal: (a: Answers) => rev(a, "G4"),
  diversity: (a: Answers) => rev(a, "G5"),
  career: (a: Answers) => rev(a, "G6"),
  wsbNegative: (a: Answers) => asIs(a, "G7"),
  wsbPositive: (a: Answers) => rev(a, "G8"),
  harassment: (a: Answers) => asIs(a, "H1"),
  socialCapital: (a: Answers) => rev(a, "H2"),
  engagement: (a: Answers) => avg(rev(a, "H3"), rev(a, "H4")),
};

export const NEW_SCALES: NewScaleDef[] = [
  // 合計（上位尺度）
  {
    key: "burdenTotal", name: "仕事の負担（合計）", domain: "合計", composite: true,
    score: (a) => avg(core.quantity(a), core.quality(a), core.physical(a), core.interpersonal(a), core.environment(a), extra.emotional(a), extra.roleConflict(a), extra.wsbNegative(a)),
    norms: { ALL: n(2.614, 0.476), MALE: n(2.593, 0.473), FEMALE: n(2.655, 0.48) },
  },
  {
    key: "taskResources", name: "仕事の資源（作業レベル）", domain: "合計", composite: true,
    score: (a) => avg(core.control(a), core.fit(a), core.skill(a), core.meaning(a), extra.roleClarity(a), extra.growth(a)),
    norms: { ALL: n(2.846, 0.496), MALE: n(2.865, 0.507), FEMALE: n(2.808, 0.47) },
  },
  {
    key: "deptResources", name: "仕事の資源（部署レベル）", domain: "合計", composite: true,
    score: (a) => avg(core.supervisor(a), core.coworker(a), extra.monetary(a), extra.esteem(a), extra.security(a), extra.leadership(a), extra.fairSupervisor(a), extra.praise(a), extra.failure(a)),
    norms: { ALL: n(2.781, 0.518), MALE: n(2.789, 0.519), FEMALE: n(2.762, 0.514) },
  },
  {
    key: "orgResources", name: "仕事の資源（事業場レベル）", domain: "合計", composite: true,
    score: (a) => avg(extra.trust(a), extra.change(a), extra.respect(a), extra.fairAppraisal(a), extra.diversity(a), extra.career(a), extra.wsbPositive(a)),
    norms: { ALL: n(2.526, 0.586), MALE: n(2.538, 0.587), FEMALE: n(2.498, 0.581) },
  },
  // 仕事の負担
  { key: "emotional", name: "情緒的負担", domain: "仕事の負担", score: extra.emotional, norms: { ALL: n(2.578, 0.861), MALE: n(2.577, 0.852), FEMALE: n(2.577, 0.877) } },
  { key: "roleConflict", name: "役割葛藤", domain: "仕事の負担", score: extra.roleConflict, norms: { ALL: n(2.663, 0.857), MALE: n(2.615, 0.86), FEMALE: n(2.758, 0.841) } },
  { key: "wsbNegative", name: "ワーク・セルフ・バランス（ネガティブ）", domain: "仕事の負担", score: extra.wsbNegative, norms: { ALL: n(2.781, 0.817), MALE: n(2.742, 0.814), FEMALE: n(2.86, 0.816) } },
  // 作業レベル資源
  { key: "roleClarity", name: "役割明確さ", domain: "作業レベル資源", score: extra.roleClarity, norms: { ALL: n(3.179, 0.644), MALE: n(3.193, 0.654), FEMALE: n(3.151, 0.622) } },
  { key: "growth", name: "成長の機会", domain: "作業レベル資源", score: extra.growth, norms: { ALL: n(2.689, 0.776), MALE: n(2.717, 0.781), FEMALE: n(2.63, 0.762) } },
  // 部署レベル資源
  { key: "monetary", name: "経済・地位報酬", domain: "部署レベル資源", score: extra.monetary, norms: { ALL: n(2.606, 0.823), MALE: n(2.622, 0.826), FEMALE: n(2.57, 0.813) } },
  { key: "esteem", name: "尊重報酬", domain: "部署レベル資源", score: extra.esteem, norms: { ALL: n(2.77, 0.715), MALE: n(2.774, 0.722), FEMALE: n(2.759, 0.699) } },
  { key: "security", name: "安定報酬", domain: "部署レベル資源", score: extra.security, norms: { ALL: n(2.985, 0.896), MALE: n(2.958, 0.894), FEMALE: n(3.044, 0.896) } },
  { key: "leadership", name: "上司のリーダーシップ", domain: "部署レベル資源", score: extra.leadership, norms: { ALL: n(2.703, 0.79), MALE: n(2.731, 0.781), FEMALE: n(2.643, 0.802) } },
  { key: "fairSupervisor", name: "上司の公正な態度", domain: "部署レベル資源", score: extra.fairSupervisor, norms: { ALL: n(2.996, 0.736), MALE: n(3.002, 0.728), FEMALE: n(2.977, 0.751) } },
  { key: "praise", name: "ほめてもらえる職場", domain: "部署レベル資源", score: extra.praise, norms: { ALL: n(2.781, 0.812), MALE: n(2.788, 0.806), FEMALE: n(2.765, 0.823) } },
  { key: "failure", name: "失敗を認める職場", domain: "部署レベル資源", score: extra.failure, norms: { ALL: n(2.848, 0.72), MALE: n(2.852, 0.728), FEMALE: n(2.836, 0.704) } },
  // 事業場レベル資源
  { key: "trust", name: "経営層との信頼関係", domain: "事業場レベル資源", score: extra.trust, norms: { ALL: n(2.677, 0.761), MALE: n(2.678, 0.771), FEMALE: n(2.671, 0.74) } },
  { key: "change", name: "変化への対応", domain: "事業場レベル資源", score: extra.change, norms: { ALL: n(2.476, 0.797), MALE: n(2.498, 0.796), FEMALE: n(2.427, 0.796) } },
  { key: "respect", name: "個人の尊重", domain: "事業場レベル資源", score: extra.respect, norms: { ALL: n(2.495, 0.789), MALE: n(2.518, 0.788), FEMALE: n(2.441, 0.788) } },
  { key: "fairAppraisal", name: "公正な人事評価", domain: "事業場レベル資源", score: extra.fairAppraisal, norms: { ALL: n(2.475, 0.826), MALE: n(2.485, 0.827), FEMALE: n(2.45, 0.824) } },
  { key: "diversity", name: "多様な労働者への対応", domain: "事業場レベル資源", score: extra.diversity, norms: { ALL: n(2.88, 0.721), MALE: n(2.895, 0.709), FEMALE: n(2.845, 0.743) } },
  { key: "career", name: "キャリア形成", domain: "事業場レベル資源", score: extra.career, norms: { ALL: n(2.486, 0.79), MALE: n(2.497, 0.788), FEMALE: n(2.46, 0.792) } },
  { key: "wsbPositive", name: "ワーク・セルフ・バランス（ポジティブ）", domain: "事業場レベル資源", score: extra.wsbPositive, norms: { ALL: n(2.191, 0.85), MALE: n(2.191, 0.847), FEMALE: n(2.191, 0.856) } },
  // アウトカム
  { key: "harassment", name: "職場のハラスメント", domain: "アウトカム", score: extra.harassment, norms: { ALL: n(3.667, 0.643), MALE: n(3.668, 0.639), FEMALE: n(3.662, 0.651) } },
  { key: "socialCapital", name: "職場の一体感（ソーシャル・キャピタル）", domain: "アウトカム", score: extra.socialCapital, norms: { ALL: n(2.735, 0.743), MALE: n(2.742, 0.741), FEMALE: n(2.717, 0.747) } },
  { key: "engagement", name: "ワーク・エンゲイジメント", domain: "アウトカム", score: extra.engagement, norms: { ALL: n(2.509, 0.725), MALE: n(2.52, 0.732), FEMALE: n(2.484, 0.71) } },
];

export type NewScaleGroupScore = {
  key: string;
  name: string;
  domain: NewScaleDef["domain"];
  composite: boolean;
  mean: number;
  nationalMean: number;
  tScore: number; // 偏差値
  effectSize: number;
};

/** 集団の尺度平均と全国標準値との比較（偏差値）。sexFilter が未指定なら全体の標準値を使用。 */
export function groupNewScales(answers: Answers[], normKey: "ALL" | Sex = "ALL"): NewScaleGroupScore[] {
  if (answers.length === 0) return [];
  return NEW_SCALES.map((def) => {
    const mean = answers.reduce((s, a) => s + def.score(a), 0) / answers.length;
    const nm = def.norms[normKey];
    const d = (mean - nm.mean) / nm.sd;
    return {
      key: def.key,
      name: def.name,
      domain: def.domain,
      composite: !!def.composite,
      mean,
      nationalMean: nm.mean,
      tScore: 50 + 10 * d,
      effectSize: d,
    };
  });
}

/** 偏差値の目安（北里大学 判定基準の 40/45/55/60 区切りを使用した本システムの表示区分） */
export function tScoreBand(t: number): { label: string; tone: "alert" | "amber" | "gray" | "brand" } {
  if (t < 40) return { label: "全国平均より大きく不良", tone: "alert" };
  if (t < 45) return { label: "全国平均よりやや不良", tone: "amber" };
  if (t < 55) return { label: "全国平均並み", tone: "gray" };
  return { label: "全国平均より良好", tone: "brand" };
}

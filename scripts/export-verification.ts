/**
 * 厚労省版ストレスチェック実施プログラムとの突合用データ出力
 *   npm run export:verification
 *
 * verification/ に以下を出力する:
 *   - answers.csv : ダミー回答（受検者ID, 性別, A1〜D2 の回答値 1〜4）→ 実施プログラムに入力する
 *   - results.csv : 本システムの採点結果（合計点 A/B/C, 素点換算 評価点 A/B/C, 19尺度の評価点, 高ストレス判定 両方式）
 *   - group.csv   : 集団（全体・男女別）の判定図の平均値・健康リスク
 *
 * 実施プログラムの出力と results.csv / group.csv を比較し、100% 一致することを確認する。
 * 回答パターンは境界値付近を含む乱数（シード固定）と、マニュアル計算例を含む。
 */
import fs from "node:fs";
import path from "node:path";
import { SCALES, scoreResponse, type Sex } from "../src/lib/stresscheck/scoring";
import { judgmentChart } from "../src/lib/stresscheck/group";
import { allItemIds, type Answers } from "../src/lib/stresscheck/questionnaires";

const N = Number(process.argv[2] ?? 200);
let seed = 57;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

const ids = allItemIds("BJSQ57");
const people: { id: string; sex: Sex; answers: Answers }[] = [];

// マニュアル 巻末資料④ の計算例（A=51, B=92, C=31 / 評価点 A=21, B=7, C=4）
const manual = [1, 1, 2, 3, 3, 1, 4, 4, 3, 3, 2, 3, 2, 4, 3, 3, 4, 1, 1, 1, 2, 3, 3, 4, 4, 4, 3, 3, 4, 4, 4, 3, 3, 2, 2, 2, 2, 3, 4, 3, 4, 2, 3, 3, 3, 3, 4, 3, 3, 4, 3, 4, 4, 3, 3, 2, 2];
people.push({ id: "V0000", sex: "MALE", answers: Object.fromEntries(ids.map((id, i) => [id, manual[i]])) });

for (let i = 1; i < N; i++) {
  // 個人ごとに偏りの異なる回答（全項目 1 固定・4 固定も含める）
  const bias = i === 1 ? 0 : i === 2 ? 1 : rand();
  const spread = i <= 2 ? 0 : 0.35 + rand() * 0.6;
  const answers: Answers = {};
  for (const id of ids) {
    const x = bias * 3 + 1 + (rand() - 0.5) * 4 * spread;
    answers[id] = Math.max(1, Math.min(4, Math.round(x)));
  }
  people.push({ id: `V${String(i).padStart(4, "0")}`, sex: rand() < 0.5 ? "MALE" : "FEMALE", answers });
}

const outDir = path.join(process.cwd(), "verification");
fs.mkdirSync(outDir, { recursive: true });
const write = (name: string, rows: (string | number)[][]) =>
  fs.writeFileSync(path.join(outDir, name), "﻿" + rows.map((r) => r.join(",")).join("\r\n") + "\r\n");

write("answers.csv", [["受検者ID", "性別", ...ids], ...people.map((p) => [p.id, p.sex === "MALE" ? "男" : "女", ...ids.map((id) => p.answers[id])])]);

write("results.csv", [
  ["受検者ID", "性別", "合計A", "合計B", "合計C", "高ストレス(合計点)", "評価点A", "評価点B", "評価点C", "高ストレス(素点換算)", ...SCALES.map((s) => s.name)],
  ...people.map((p) => {
    const r = scoreResponse("BJSQ57", p.answers, p.sex, "SUM");
    return [
      p.id, p.sex === "MALE" ? "男" : "女",
      r.sum.A, r.sum.B, r.sum.C, r.highStress.bySum ? 1 : 0,
      r.converted.A, r.converted.B, r.converted.C, r.highStress.byConverted ? 1 : 0,
      ...r.scales.map((s) => s.point),
    ];
  }),
]);

const charts = (["MIXED", "MALE", "FEMALE"] as const).map((k) => judgmentChart(people, k)!);
write("group.csv", [
  ["判定図", "人数", "量的負担", "コントロール", "上司の支援", "同僚の支援", "健康リスク(量-ｺﾝﾄﾛｰﾙ)", "健康リスク(職場の支援)", "総合健康リスク"],
  ...charts.map((c) => [c.kind === "MIXED" ? "男女用" : c.kind === "MALE" ? "男性用" : "女性用", c.n, c.means.quantity, c.means.control, c.means.supervisor, c.means.coworker, c.riskQuantityControl, c.riskSupport, c.riskTotal]),
]);

const high = people.filter((p) => scoreResponse("BJSQ57", p.answers, p.sex).highStress.bySum).length;
console.log(`verification/ に ${people.length} 名分を出力しました（合計点方式の高ストレス ${high} 名）。`);

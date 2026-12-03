import Link from "next/link";
import type { GroupResult } from "@/lib/stresscheck/analysis";
import type { ChartKind } from "@/lib/stresscheck/group";
import { tScoreBand } from "@/lib/stresscheck/scoring80";
import { MIN_GROUP_SIZE, QUESTIONNAIRE_LABEL } from "@/lib/constants";
import { JudgmentCharts } from "./judgment-chart";
import { PdfButton } from "./pdf-button";
import { Badge, Card, Notice, Stat, Table, buttonClass, cx, pct } from "./ui";

const KIND_LABEL: Record<ChartKind, string> = { MIXED: "男女計", MALE: "男性", FEMALE: "女性" };

export function GroupAnalysisView({
  company,
  campaign,
  enrolled,
  overall,
  byDept,
  basePath,
  csvHref,
  dept,
  kind,
  showHighStress,
}: {
  company: string;
  campaign: { name: string; questionnaire: string };
  enrolled: number;
  overall: GroupResult;
  byDept: GroupResult[];
  basePath: string;
  csvHref: string;
  dept?: string;
  kind: ChartKind;
  showHighStress: boolean;
}) {
  const target = (dept && byDept.find((d) => d.label === dept)) || overall;
  const chart = target.suppressed ? null : target.charts[kind] ?? target.charts.MIXED;
  const visibleDepts = byDept.filter((d) => !d.suppressed && d.charts.MIXED);
  const href = (d?: string, k?: ChartKind) => {
    const sp = new URLSearchParams();
    if (d) sp.set("dept", d);
    if (k && k !== "MIXED") sp.set("kind", k);
    const q = sp.toString();
    return q ? `${basePath}?${q}` : basePath;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-gray-500">{company}</p>
          <h1 className="text-xl font-bold sm:text-2xl">集団分析結果</h1>
          <p className="text-sm text-gray-600">
            {campaign.name}（{QUESTIONNAIRE_LABEL[campaign.questionnaire]}）
          </p>
        </div>
        <div className="no-print flex gap-2">
          <a href={csvHref} className={buttonClass()}>
            CSV出力
          </a>
          <PdfButton path={basePath} query={new URLSearchParams({ ...(dept ? { dept } : {}), ...(kind !== "MIXED" ? { kind } : {}) }).toString()} />
        </div>
      </div>

      <Notice tone="lock">
        集団分析は個人が特定されないよう、受検者が <b>{MIN_GROUP_SIZE}人未満</b>の集団は集計結果を表示しません（ストレスチェック指針）。
        個人の結果・高ストレス該当者の氏名はこの画面には含まれません。
      </Notice>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="受検者数" value={`${overall.n}名`} sub={`対象 ${enrolled}名`} />
        <Stat label="受検率" value={pct(overall.n, enrolled)} />
        <Stat
          label="高ストレス者の割合"
          value={showHighStress && !overall.suppressed ? pct(overall.highStress, overall.n) : "—"}
          sub={showHighStress && !overall.suppressed ? `${overall.highStress}名` : "非表示"}
          tone="alert"
        />
        <Stat label="総合健康リスク（全体）" value={overall.suppressed ? "—" : overall.charts.MIXED?.riskTotal ?? "—"} sub="全国平均 = 100" tone="brand" />
      </div>

      {overall.suppressed && (
        <Notice tone="warn">
          事業場全体の受検者が {overall.n} 名のため（{MIN_GROUP_SIZE}名未満）、集団分析結果を表示できません。受検者が {MIN_GROUP_SIZE} 名以上になると自動で表示されます。
        </Notice>
      )}

      {!overall.suppressed && (
        <>
          <Card
            title={
              <span>
                仕事のストレス判定図 — <span className="text-brand-700">{target.label}</span>
                <span className="ml-2 text-sm font-normal text-gray-500">（{target.n}名・{KIND_LABEL[chart?.kind ?? "MIXED"]}）</span>
              </span>
            }
          >
            <div className="no-print mb-4 flex flex-wrap gap-2 text-sm">
              <span className="self-center text-xs text-gray-500">対象:</span>
              <ChipLink href={href(undefined, kind)} active={target === overall}>
                事業場全体
              </ChipLink>
              {byDept.map((d) => (
                <ChipLink key={d.label} href={href(d.label, kind)} active={target === d} disabled={d.suppressed}>
                  {d.label}
                  {d.suppressed && "（10人未満）"}
                </ChipLink>
              ))}
              <span className="ml-3 self-center text-xs text-gray-500">判定図:</span>
              {(["MIXED", "MALE", "FEMALE"] as ChartKind[]).map((k) => (
                <ChipLink key={k} href={href(dept, k)} active={(chart?.kind ?? "MIXED") === k} disabled={k !== "MIXED" && !target.charts[k]}>
                  {KIND_LABEL[k]}
                </ChipLink>
              ))}
            </div>
            {target.suppressed || !chart ? (
              <Notice tone="warn">この集団は受検者が {MIN_GROUP_SIZE} 名未満のため表示できません。</Notice>
            ) : (
              <>
                <JudgmentCharts
                  main={chart}
                  others={target === overall ? visibleDepts.map((d) => ({ label: d.label, chart: d.charts.MIXED! })) : []}
                />
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <MeanBox label="仕事の量的負担" value={chart.means.quantity} national={chart.national.quantity} higherIsWorse />
                  <MeanBox label="仕事のコントロール" value={chart.means.control} national={chart.national.control} />
                  <MeanBox label="上司の支援" value={chart.means.supervisor} national={chart.national.supervisor} />
                  <MeanBox label="同僚の支援" value={chart.means.coworker} national={chart.national.coworker} />
                </div>
                <div className="mt-4 rounded-xl bg-brand-50 p-4 text-sm">
                  <p>
                    <b>総合健康リスク {chart.riskTotal}</b>
                    <span className="ml-2 text-gray-600">
                      （量－コントロール {chart.riskQuantityControl} × 職場の支援 {chart.riskSupport} ÷ 100）
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-gray-600">
                    全国平均を 100 とし、この集団で健康問題が起きる可能性が全国平均に比べて何%増減しているかを示します。
                    {chart.kind === "MIXED" && "男女計は男性の判定図（全国平均値・係数）で評価しています（実施マニュアル）。"}
                  </p>
                </div>
              </>
            )}
          </Card>

          <Card title="部署別 健康リスク">
            <Table>
              <thead>
                <tr>
                  <th>部署</th>
                  <th className="text-right">受検者</th>
                  <th className="text-right">量的負担</th>
                  <th className="text-right">コントロール</th>
                  <th className="text-right">上司の支援</th>
                  <th className="text-right">同僚の支援</th>
                  <th className="text-right">量－ｺﾝﾄﾛｰﾙ</th>
                  <th className="text-right">職場の支援</th>
                  <th className="text-right">総合</th>
                </tr>
              </thead>
              <tbody>
                {[overall, ...byDept].map((g) => {
                  const c = g.charts.MIXED;
                  return (
                    <tr key={g.label} className={g === overall ? "bg-gray-50 font-semibold" : ""}>
                      <td>{g.label}</td>
                      <td className="text-right tabular-nums">{g.n}名</td>
                      {g.suppressed || !c ? (
                        <td colSpan={7} className="text-center text-xs text-gray-400">
                          10人未満のため非表示
                        </td>
                      ) : (
                        <>
                          <td className="text-right tabular-nums">{c.means.quantity.toFixed(1)}</td>
                          <td className="text-right tabular-nums">{c.means.control.toFixed(1)}</td>
                          <td className="text-right tabular-nums">{c.means.supervisor.toFixed(1)}</td>
                          <td className="text-right tabular-nums">{c.means.coworker.toFixed(1)}</td>
                          <td className="text-right tabular-nums">{c.riskQuantityControl}</td>
                          <td className="text-right tabular-nums">{c.riskSupport}</td>
                          <td className="text-right">
                            <RiskBadge risk={c.riskTotal} />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>

          <Card title={`尺度別 平均評価点 — ${target.label}`}>
            {target.suppressed ? (
              <Notice tone="warn">この集団は受検者が {MIN_GROUP_SIZE} 名未満のため表示できません。</Notice>
            ) : (
              <>
                <p className="mb-3 text-xs text-gray-500">素点換算表による 5 段階評価点の集団平均（5 = 良好、1 = ストレスの程度が高い、3 = 普通）</p>
                <div className="grid gap-x-8 gap-y-1.5 md:grid-cols-2">
                  {target.scaleMeans.map((s) => (
                    <div key={s.key} className="grid grid-cols-[minmax(0,11rem)_1fr_2.5rem] items-center gap-2 text-sm">
                      <span className="truncate text-xs">{s.name}</span>
                      <div className="relative h-2.5 rounded-full bg-gray-100">
                        <div className="absolute inset-y-0 left-1/2 w-px bg-gray-300" />
                        <div
                          className={cx("h-full rounded-full", s.mean < 2.5 ? "bg-alert-600" : s.mean < 3 ? "bg-amber-400" : "bg-brand-500")}
                          style={{ width: `${((s.mean - 1) / 4) * 100}%` }}
                        />
                      </div>
                      <span className="text-right text-xs tabular-nums">{s.mean.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {campaign.questionnaire === "BJSQ80" && !target.suppressed && target.newScales.length > 0 && (
            <Card title={`新職業性ストレス簡易調査票（80項目版）追加尺度 — ${target.label}`}>
              <p className="mb-3 text-xs text-gray-500">
                各尺度は 1〜4 点（高いほど良好）。全国標準値（令和5-6年度 厚労科研 北里大学, N=1,637,642）と比較した偏差値を表示しています。偏差値 45 未満は全国平均より不良な傾向です。
              </p>
              <Table>
                <thead>
                  <tr>
                    <th>領域</th>
                    <th>尺度</th>
                    <th className="text-right">集団平均</th>
                    <th className="text-right">全国平均</th>
                    <th className="w-1/3">偏差値</th>
                  </tr>
                </thead>
                <tbody>
                  {target.newScales.map((s) => {
                    const band = tScoreBand(s.tScore);
                    const w = Math.max(0, Math.min(100, ((s.tScore - 25) / 50) * 100));
                    return (
                      <tr key={s.key} className={s.composite ? "bg-gray-50 font-semibold" : ""}>
                        <td className="text-xs text-gray-500">{s.domain}</td>
                        <td className="text-sm">{s.name}</td>
                        <td className="text-right tabular-nums">{s.mean.toFixed(2)}</td>
                        <td className="text-right tabular-nums text-gray-500">{s.nationalMean.toFixed(2)}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="relative h-2.5 flex-1 rounded-full bg-gray-100">
                              <div className="absolute inset-y-0 left-1/2 w-px bg-gray-400" />
                              <div
                                className={cx("absolute top-0 h-full w-2 -translate-x-1/2 rounded-full", band.tone === "alert" ? "bg-alert-600" : band.tone === "amber" ? "bg-amber-400" : band.tone === "brand" ? "bg-brand-500" : "bg-gray-500")}
                                style={{ left: `${w}%` }}
                              />
                            </div>
                            <span className="w-9 text-right text-xs tabular-nums">{s.tScore.toFixed(1)}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function ChipLink({ href, active, disabled, children }: { href: string; active: boolean; disabled?: boolean; children: React.ReactNode }) {
  if (disabled)
    return <span className="cursor-not-allowed rounded-full px-3 py-1 text-xs text-gray-400 ring-1 ring-gray-200">{children}</span>;
  return (
    <Link
      href={href}
      scroll={false}
      className={cx("rounded-full px-3 py-1 text-xs ring-1", active ? "bg-brand-600 font-semibold text-white ring-brand-600" : "bg-white text-gray-700 ring-gray-300 hover:bg-brand-50")}
    >
      {children}
    </Link>
  );
}

function MeanBox({ label, value, national, higherIsWorse }: { label: string; value: number; national: number; higherIsWorse?: boolean }) {
  const worse = higherIsWorse ? value > national : value < national;
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-bold tabular-nums">
        {value.toFixed(1)}
        <span className={cx("ml-1 text-xs font-normal", worse ? "text-alert-600" : "text-brand-700")}>
          {worse ? "▼" : "▲"} 全国 {national.toFixed(1)}
        </span>
      </p>
    </div>
  );
}

export function RiskBadge({ risk }: { risk: number }) {
  return <Badge tone={risk >= 120 ? "alert" : risk >= 110 ? "amber" : risk <= 90 ? "brand" : "gray"}>{risk}</Badge>;
}

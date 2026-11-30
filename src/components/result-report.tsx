import type { IndividualResult, ScaleKey } from "@/lib/stresscheck/scoring";
import { HIGH_STRESS_METHOD_LABEL, QUESTIONNAIRE_LABEL } from "@/lib/constants";
import { Radar } from "./radar";
import { cx, fmtDate } from "./ui";

const SHORT: Record<ScaleKey, string> = {
  workloadQuantity: "仕事の量",
  workloadQuality: "仕事の質",
  physicalLoad: "身体的負担",
  interpersonal: "対人関係",
  environment: "職場環境",
  control: "コントロール度",
  skillUse: "技能の活用",
  jobFit: "仕事の適性",
  worthwhile: "働きがい",
  vigor: "活気",
  irritability: "イライラ感",
  fatigue: "疲労感",
  anxiety: "不安感",
  depression: "抑うつ感",
  somatic: "身体愁訴",
  supervisorSupport: "上司の支援",
  coworkerSupport: "同僚の支援",
  familySupport: "家族・友人の支援",
  satisfaction: "満足度",
};

export type ReportMeta = {
  name: string;
  employeeNo: string;
  company: string;
  department: string | null;
  campaign: string;
  submittedAt: Date | null;
  implementer: string;
};

export function ResultReport({ result, meta }: { result: IndividualResult; meta: ReportMeta }) {
  const high = result.highStress.isHighStress;
  const byArea = (area: string) => result.scales.filter((s) => s.area === area);
  const radarItems = (area: string | string[]) =>
    result.scales.filter((s) => (Array.isArray(area) ? area.includes(s.area) : s.area === area)).map((s) => ({ label: SHORT[s.key], value: s.point }));

  return (
    <article className="print-area space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-brand-600">ストレスチェック結果のお知らせ（個人結果）</p>
          <h2 className="mt-1 text-xl font-bold">
            {meta.name} 様<span className="ml-2 text-sm font-normal text-gray-500">（{meta.employeeNo}）</span>
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {meta.company}
            {meta.department ? `　${meta.department}` : ""}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-gray-600">
          <dt>実施回</dt>
          <dd>{meta.campaign}</dd>
          <dt>受検日</dt>
          <dd>{fmtDate(meta.submittedAt)}</dd>
          <dt>調査票</dt>
          <dd>{QUESTIONNAIRE_LABEL[result.questionnaire]}</dd>
          <dt>実施者</dt>
          <dd>{meta.implementer}</dd>
        </dl>
      </header>

      {/* 判定 */}
      <section
        className={cx(
          "avoid-break rounded-xl p-5 ring-1",
          high ? "bg-alert-50 ring-alert-100" : "bg-brand-50 ring-brand-200",
        )}
      >
        <p className={cx("text-xs font-semibold", high ? "text-alert-700" : "text-brand-700")}>判定結果</p>
        <p className={cx("mt-1 text-xl font-bold", high ? "text-alert-700" : "text-brand-900")}>
          {high ? "高ストレス者に該当します" : "高ストレス者には該当しません"}
        </p>
        {high ? (
          <div className="mt-3 space-y-2 text-sm leading-relaxed text-gray-800">
            <p>
              あなたのストレスの程度は高い状態にあります。ストレスによる心身の反応が強く出ている、またはストレスの原因となる要因が多く周囲のサポートが少ない状態です。
            </p>
            <p className="font-semibold">
              医師による面接指導を受けることをお勧めします。面接指導は、結果の通知を受けた日から 1 か月以内にお申し出ください。
            </p>
            <p>
              面接指導をお申し出いただくと、会社（事業者）にストレスチェック結果が提供されます。面接指導の結果に基づき、必要に応じて業務の負担軽減などの措置が検討されます。面接指導を申し出たことを理由とする不利益な取扱いは法律で禁止されています。
            </p>
            <p>
              面接指導を希望しない場合でも、実施者（{meta.implementer}）や社内外の相談窓口へご相談いただけます。
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-gray-800">
            現在のストレスの程度は、高ストレスの基準には該当していません。下のグラフで点数が低い（中心に近い）項目は、ストレスの要因や反応がやや強い可能性があります。十分な睡眠・休養をとり、気になる症状がある場合は早めに相談窓口へご相談ください。
          </p>
        )}
      </section>

      {/* プロフィール */}
      <section className="avoid-break">
        <h3 className="mb-1 text-base font-bold">ストレスプロフィール</h3>
        <p className="mb-3 text-xs text-gray-500">各項目を 5 段階で評価しています（5 = 良好、1 = ストレスの程度が高い）。中心に近いほどストレスが高い状態です。</p>
        <div className="grid gap-4 md:grid-cols-3">
          <Radar title="ストレスの原因と考えられる因子" items={radarItems("A")} />
          <Radar title="ストレスによっておこる心身の反応" items={radarItems("B")} />
          <Radar title="ストレス反応に影響を与える他の因子" items={radarItems(["C", "D"])} />
        </div>
      </section>

      <section className="avoid-break">
        <h3 className="mb-2 text-base font-bold">尺度別の評価</h3>
        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["A", "ストレスの原因と考えられる因子"],
              ["B", "心身のストレス反応"],
              ["C", "周囲のサポート"],
            ] as const
          ).map(([area, label]) => (
            <table key={area} className="w-full text-xs">
              <thead>
                <tr className="text-gray-500">
                  <th className="pb-1 text-left font-semibold">{label}</th>
                  <th className="pb-1 text-right font-semibold">評価点</th>
                </tr>
              </thead>
              <tbody>
                {[...byArea(area), ...(area === "C" ? byArea("D") : [])].map((s) => (
                  <tr key={s.key} className="border-t border-gray-100">
                    <td className="py-1.5">
                      {s.name}
                      <span className="block text-[10px] text-gray-400">素点 {s.raw}・{s.columnLabel}</span>
                    </td>
                    <td className="py-1.5 text-right">
                      <PointDots value={s.point} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </section>

      <section className="avoid-break rounded-xl bg-gray-50 p-4 text-xs text-gray-600">
        <p className="font-semibold text-gray-700">判定の根拠（{HIGH_STRESS_METHOD_LABEL[result.highStress.method]}）</p>
        {result.highStress.method === "SUM" ? (
          <p className="mt-1">
            心身のストレス反応（B）合計 <b>{result.sum.B}</b> 点 ／ ストレスの原因（A）＋周囲のサポート（C）合計 <b>{result.sum.A + result.sum.C}</b> 点
            <span className="block text-gray-500">基準: B が 77 点以上、または A＋C が 76 点以上かつ B が 63 点以上</span>
          </p>
        ) : (
          <p className="mt-1">
            心身のストレス反応（6尺度）評価点合計 <b>{result.converted.B}</b> 点 ／ ストレスの原因＋周囲のサポート（12尺度）評価点合計 <b>{result.converted.A + result.converted.C}</b> 点
            <span className="block text-gray-500">基準: B が 12 点以下、または A＋C が 26 点以下かつ B が 17 点以下</span>
          </p>
        )}
        <p className="mt-2 text-gray-500">
          判定は厚生労働省「労働安全衛生法に基づくストレスチェック制度実施マニュアル」の評価基準の例に基づき、実施者の確認を経て行われます。
        </p>
      </section>
    </article>
  );
}

function PointDots({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`評価点 ${value}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={cx("h-2 w-2 rounded-full", i <= value ? (value <= 2 ? "bg-alert-600" : "bg-brand-500") : "bg-gray-200")}
        />
      ))}
      <span className="ml-1 w-3 text-right font-semibold tabular-nums">{value}</span>
    </span>
  );
}

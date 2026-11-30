/**
 * 仕事のストレス判定図（量-コントロール判定図 / 職場の支援判定図）の SVG 描画
 */
import { isoRiskQuantityControl, isoRiskSupport, type JudgmentChart } from "@/lib/stresscheck/group";

const W = 320;
const H = 300;
const PAD = { l: 44, r: 14, t: 14, b: 40 };
const RISKS = [80, 90, 100, 110, 120, 130, 150];

type Pt = { label: string; x: number; y: number; main?: boolean };

function Frame({
  xLabel, yLabel, xr, yr, lines, points, national,
}: {
  xLabel: string; yLabel: string; xr: [number, number]; yr: [number, number];
  lines: { risk: number; pts: [number, number][] }[];
  points: Pt[]; national: { x: number; y: number };
}) {
  const sx = (x: number) => PAD.l + ((x - xr[0]) / (xr[1] - xr[0])) * (W - PAD.l - PAD.r);
  const sy = (y: number) => H - PAD.b - ((y - yr[0]) / (yr[1] - yr[0])) * (H - PAD.t - PAD.b);
  const ticks = (r: [number, number]) => Array.from({ length: r[1] - r[0] + 1 }, (_, i) => r[0] + i);
  const clipId = `clip-${xLabel}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[380px]" role="img" aria-label={`${xLabel}と${yLabel}の判定図`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} />
        </clipPath>
      </defs>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="#fafafa" stroke="#d1d5db" />
      {ticks(xr).map((t) => (
        <g key={`x${t}`}>
          <line x1={sx(t)} x2={sx(t)} y1={PAD.t} y2={H - PAD.b} stroke="#f0f0f0" />
          <text x={sx(t)} y={H - PAD.b + 13} textAnchor="middle" fontSize={9} fill="#6b7280">{t}</text>
        </g>
      ))}
      {ticks(yr).map((t) => (
        <g key={`y${t}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#f0f0f0" />
          <text x={PAD.l - 6} y={sy(t) + 3} textAnchor="end" fontSize={9} fill="#6b7280">{t}</text>
        </g>
      ))}
      <g clipPath={`url(#${clipId})`}>
        {lines.map((l) => (
          <polyline
            key={l.risk}
            points={l.pts.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ")}
            fill="none"
            stroke={l.risk === 100 ? "#6b7280" : l.risk >= 120 ? "#e5a397" : "#cbd5e1"}
            strokeWidth={l.risk === 100 ? 1.4 : 1}
            strokeDasharray={l.risk === 100 ? undefined : "4 3"}
          />
        ))}
      </g>
      {lines.map((l) => {
        // ラベルは枠内に入る最後の点に付与
        const inside = l.pts.filter(([x, y]) => x >= xr[0] && x <= xr[1] && y >= yr[0] && y <= yr[1]);
        const p = inside[inside.length - 1];
        return p ? (
          <text key={`t${l.risk}`} x={sx(p[0]) - 2} y={sy(p[1]) - 3} fontSize={8} textAnchor="end" fill={l.risk >= 120 ? "#b9402b" : "#64748b"}>
            {l.risk}
          </text>
        ) : null;
      })}
      {/* 全国平均 */}
      <g>
        <rect x={sx(national.x) - 4} y={sy(national.y) - 4} width={8} height={8} transform={`rotate(45 ${sx(national.x)} ${sy(national.y)})`} fill="#fff" stroke="#374151" strokeWidth={1.5} />
      </g>
      {points.map((p) => (
        <g key={p.label}>
          <circle cx={sx(p.x)} cy={sy(p.y)} r={p.main ? 6 : 4} fill={p.main ? "#1f7368" : "#7dd3c8"} stroke="#fff" strokeWidth={1.5} />
          <text x={sx(p.x) + 8} y={sy(p.y) + 3} fontSize={p.main ? 10 : 9} fontWeight={p.main ? 700 : 400} fill="#111827">{p.label}</text>
        </g>
      ))}
      <text x={(PAD.l + W - PAD.r) / 2} y={H - 8} textAnchor="middle" fontSize={10} fill="#374151">{xLabel} →</text>
      <text x={12} y={(PAD.t + H - PAD.b) / 2} textAnchor="middle" fontSize={10} fill="#374151" transform={`rotate(-90 12 ${(PAD.t + H - PAD.b) / 2})`}>{yLabel} →</text>
    </svg>
  );
}

/** main: 主対象（全体 or 部署）。others: 比較表示する他の部署 */
export function JudgmentCharts({ main, others = [] }: { main: JudgmentChart; others?: { label: string; chart: JudgmentChart }[] }) {
  const constSex = main.kind === "FEMALE" ? "FEMALE" : "MALE";
  const steps = (r: [number, number]) => Array.from({ length: 41 }, (_, i) => r[0] + ((r[1] - r[0]) * i) / 40);

  // 量-コントロール判定図: 横軸 = 仕事の量的負担, 縦軸 = 仕事のコントロール
  const qcX: [number, number] = [5, 12];
  const qcY: [number, number] = [4, 11];
  const qcLines = RISKS.map((risk) => ({ risk, pts: steps(qcY).map((c) => [isoRiskQuantityControl(risk, c, constSex), c] as [number, number]) }));

  // 職場の支援判定図: 横軸 = 上司の支援, 縦軸 = 同僚の支援
  const spX: [number, number] = [4, 11];
  const spY: [number, number] = [4, 11];
  const spLines = RISKS.map((risk) => ({ risk, pts: steps(spX).map((s) => [s, isoRiskSupport(risk, s, constSex)] as [number, number]) }));

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <figure className="avoid-break">
        <figcaption className="mb-1 text-sm font-semibold">
          量－コントロール判定図 <span className="ml-1 text-alert-700">健康リスク {main.riskQuantityControl}</span>
        </figcaption>
        <Frame
          xLabel="仕事の量的負担"
          yLabel="仕事のコントロール"
          xr={qcX}
          yr={qcY}
          lines={qcLines}
          national={{ x: main.national.quantity, y: main.national.control }}
          points={[
            ...others.map((o) => ({ label: o.label, x: o.chart.means.quantity, y: o.chart.means.control })),
            { label: "対象集団", x: main.means.quantity, y: main.means.control, main: true },
          ]}
        />
      </figure>
      <figure className="avoid-break">
        <figcaption className="mb-1 text-sm font-semibold">
          職場の支援判定図 <span className="ml-1 text-alert-700">健康リスク {main.riskSupport}</span>
        </figcaption>
        <Frame
          xLabel="上司の支援"
          yLabel="同僚の支援"
          xr={spX}
          yr={spY}
          lines={spLines}
          national={{ x: main.national.supervisor, y: main.national.coworker }}
          points={[
            ...others.map((o) => ({ label: o.label, x: o.chart.means.supervisor, y: o.chart.means.coworker })),
            { label: "対象集団", x: main.means.supervisor, y: main.means.coworker, main: true },
          ]}
        />
      </figure>
    </div>
  );
}

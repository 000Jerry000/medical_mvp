/**
 * 5段階評価点（1〜5, 外側ほど良好）のレーダーチャート。厚労省版プログラムの個人結果と同じく、
 * 中心に近いほどストレスの程度が高いことを示す。
 */
export function Radar({ title, items, size = 260 }: { title: string; items: { label: string; value: number }[]; size?: number }) {
  // ラベルが切れないよう左右に余白を取る
  const padX = 46;
  const vw = size + padX * 2;
  const cx = vw / 2;
  const cy = size / 2 + 4;
  const R = size / 2 - 44;
  const n = items.length;
  const ang = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * (R * v) / 5, cy + Math.sin(ang(i)) * (R * v) / 5] as const;
  const poly = (v: (i: number) => number) => items.map((_, i) => pt(i, v(i)).join(",")).join(" ");

  return (
    <figure className="avoid-break">
      <figcaption className="mb-1 text-center text-sm font-semibold">{title}</figcaption>
      <svg viewBox={`0 0 ${vw} ${size}`} className="mx-auto w-full max-w-[340px]" role="img" aria-label={title}>
        {[1, 2, 3, 4, 5].map((lv) => (
          <polygon key={lv} points={poly(() => lv)} fill={lv === 3 ? "#f3f4f6" : "none"} stroke={lv === 3 ? "#9ca3af" : "#e5e7eb"} strokeDasharray={lv === 3 ? "3 3" : undefined} />
        ))}
        {items.map((_, i) => {
          const [x, y] = pt(i, 5);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#e5e7eb" />;
        })}
        <polygon points={poly((i) => items[i].value)} fill="rgba(42,140,128,0.22)" stroke="#1f7368" strokeWidth={2} />
        {items.map((it, i) => {
          const [x, y] = pt(i, it.value);
          return <circle key={i} cx={x} cy={y} r={3} fill={it.value <= 2 ? "#b9402b" : "#1f7368"} />;
        })}
        {items.map((it, i) => {
          const [x, y] = pt(i, 6.0);
          const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
          return (
            <text key={i} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize={10} fill="#374151">
              {it.label.length > 6 ? (
                <>
                  <tspan x={x} dy="-0.55em">{it.label.slice(0, Math.ceil(it.label.length / 2))}</tspan>
                  <tspan x={x} dy="1.1em">{it.label.slice(Math.ceil(it.label.length / 2))}</tspan>
                </>
              ) : (
                it.label
              )}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}

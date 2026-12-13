/* Small SVG line of one series (holders per day). Server-rendered; no motion. */
export function Spark({ points, label, height = 120 }: { points: { x: string; y: number }[]; label: string; height?: number }) {
  if (points.length < 2) return <p className="text-[13px] text-subtle">The series starts with the second census day.</p>;
  const w = 640;
  const min = Math.min(...points.map((p) => p.y));
  const max = Math.max(...points.map((p) => p.y));
  const span = Math.max(1, max - min);
  const xy = points.map((p, i) => [(i / (points.length - 1)) * (w - 20) + 10, height - 14 - ((p.y - min) / span) * (height - 34)] as const);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label={label}>
      <path d={`${d} L${xy.at(-1)![0]},${height - 4} L${xy[0][0]},${height - 4} Z`} fill="rgb(204 255 0 / 0.08)" />
      <path d={d} fill="none" stroke="#ccff00" strokeWidth="2" />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill="#030603" stroke="#ccff00" strokeWidth="1.5">
          <title>{`${points[i].x}: ${points[i].y.toLocaleString("en-US")}`}</title>
        </circle>
      ))}
      <text x="10" y="12" fill="rgb(255 255 255 / 0.6)" fontSize="11">
        {max.toLocaleString("en-US")}
      </text>
      <text x="10" y={height - 18} fill="rgb(255 255 255 / 0.6)" fontSize="11">
        {min.toLocaleString("en-US")}
      </text>
    </svg>
  );
}

// 30 years of weeks like this one, as a histogram. Bars on the paying side of
// the line are lit.

export default function HistoryChart({ histogram, threshold, type, unit, height = 150 }) {
  if (!histogram) return null;
  const { start, width, counts, openEnded } = histogram;
  const W = 520;
  const pad = 6;
  const base = height - 22;
  const max = Math.max(...counts);
  const bw = (W - pad * 2) / counts.length;
  const binStart = (i) => start + i * width;
  const pays = (i) => (type === "dry" ? binStart(i) + width <= threshold : binStart(i) >= threshold);
  const lineX = pad + ((threshold - start) / width) * bw;

  return (
    <svg className={`hist-chart hist-${type}`} viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Past weeks by outcome">
      {counts.map((c, i) => {
        const h = max ? (c / max) * (base - 8) : 0;
        return (
          <rect
            key={i}
            className={`hbar-r ${pays(i) ? "on" : ""}`}
            x={pad + i * bw + 1.5}
            y={base - h}
            width={bw - 3}
            height={Math.max(h, c ? 2 : 0)}
            rx="3"
            style={{ animationDelay: `${i * 25}ms` }}
          />
        );
      })}
      <line className="hist-axis" x1={pad} x2={W - pad} y1={base + 0.5} y2={base + 0.5} />
      <line className="hist-line" x1={lineX} x2={lineX} y1={0} y2={base + 4} />
      <text className="hist-tick" x={pad} y={height - 4}>
        {start} {unit}
      </text>
      <text className="hist-tick" x={lineX} y={height - 4} textAnchor="middle">
        {threshold}
      </text>
      <text className="hist-tick" x={W - pad} y={height - 4} textAnchor="end">
        {Math.round(start + counts.length * width)}
        {openEnded ? "+" : ""} {unit}
      </text>
    </svg>
  );
}

// "31 futures": one dot per forecast run, placed at that run's week total (or
// average high). Dots on the paying side of the line glow. Pure SVG, no JS.

function layout(values, x, r) {
  // Simple beeswarm: each dot takes the lowest row where it doesn't touch a neighbour.
  const placed = [];
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  for (const d of sorted) {
    const cx = x(d.v);
    let row = 0;
    while (placed.some((p) => p.row === row && Math.abs(p.cx - cx) < r * 2.15)) row++;
    placed.push({ ...d, cx, row });
  }
  return placed;
}

export default function Futures({ values, threshold, type, unit, height = 120, width = 600, compact = false }) {
  if (!values?.length) return null;
  const W = width;
  const pad = 18;
  const r = compact ? 5.5 : 8.5;
  let lo;
  let hi;
  let capped = false;
  if (type === "dry") {
    // Rain has a long tail; cap the axis so the line isn't squeezed against the left edge.
    lo = 0;
    const cap = threshold * 6;
    hi = Math.min(Math.max(threshold * 2.5, ...values) * 1.04, cap);
    capped = Math.max(...values) > hi;
  } else {
    lo = Math.floor(Math.min(threshold - 1.5, ...values) - 0.5);
    hi = Math.ceil(Math.max(threshold + 1.5, ...values) + 0.5);
  }
  const x = (v) => pad + ((Math.min(v, hi) - lo) / (hi - lo)) * (W - pad * 2);
  const dots = layout(values, x, r);
  const rows = Math.max(...dots.map((d) => d.row)) + 1;
  const base = height - 26;
  const rowH = Math.min(r * 2.1, (base - 10) / rows);
  const pays = (v) => (type === "dry" ? v < threshold : v > threshold);
  const lineX = x(threshold);
  const yes = values.filter(pays).length;
  // Put the label on whichever side of the line has room.
  const labelRight = lineX < W * 0.45;

  return (
    <figure className={`futures futures-${type} ${compact ? "futures-compact" : ""}`}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`${yes} of ${values.length} forecast runs pay out`}>
        <defs>
          <filter id={`glow-${type}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* the side of the line where cover pays */}
        <rect
          className="futures-zone"
          x={type === "dry" ? pad : lineX}
          y={4}
          width={type === "dry" ? lineX - pad : W - pad - lineX}
          height={base - 4}
          rx="8"
        />
        <line className="futures-axis" x1={pad} x2={W - pad} y1={base + 0.5} y2={base + 0.5} />
        <line className="futures-line" x1={lineX} x2={lineX} y1={2} y2={base + 6} />
        <text
          className="futures-line-label"
          x={labelRight ? lineX + 7 : lineX - 7}
          y={14}
          textAnchor={labelRight ? "start" : "end"}
        >
          {type === "dry" ? `pays under ${threshold} ${unit}` : `pays above ${threshold} ${unit}`}
        </text>
        {dots.map((d, k) => {
          const on = pays(d.v);
          return (
            <circle
              key={d.i}
              className={`fdot ${on ? "fdot-on" : ""}`}
              cx={d.cx}
              cy={base - r - 2 - d.row * rowH}
              r={r}
              filter={on ? `url(#glow-${type})` : undefined}
              style={{ animationDelay: `${120 + k * 28}ms` }}
            >
              <title>{`${d.v} ${unit}`}</title>
            </circle>
          );
        })}
        <text className="futures-tick" x={pad} y={height - 6}>
          {lo} {unit}
        </text>
        <text className="futures-tick" x={W - pad} y={height - 6} textAnchor="end">
          {Math.round(hi)}
          {capped ? "+" : ""} {unit}
        </text>
      </svg>
    </figure>
  );
}

// The dynamic pm-AMM's liquidity over a market's life: L(t) = L0 · √(T − t).

export default function DecayCurve({ height = 150 }) {
  const W = 520;
  const pad = 10;
  const base = height - 24;
  const pts = Array.from({ length: 61 }, (_, i) => {
    const t = i / 60;
    const x = pad + t * (W - pad * 2);
    const y = 10 + (1 - Math.sqrt(1 - t)) * (base - 10);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `M${pad},${base} L${pts.join(" L")} L${W - pad},${base} Z`;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <svg className="decay" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Pool depth falls with the square root of time left">
      <defs>
        <linearGradient id="decay-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc4ff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#7cc4ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#decay-fill)" />
      <polyline className="decay-line" points={pts.join(" ")} />
      <line className="hist-axis" x1={pad} x2={W - pad} y1={base + 0.5} y2={base + 0.5} />
      {days.map((d, i) => (
        <text key={d} className="hist-tick" x={pad + ((i + 0.5) / 7) * (W - pad * 2)} y={height - 6} textAnchor="middle">
          {d}
        </text>
      ))}
      <text className="decay-label" x={W - pad - 4} y={22} textAnchor="end">
        L = L₀ √(T − t)
      </text>
    </svg>
  );
}

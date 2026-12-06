// A ring showing the forecast chance, with a tick where a normal year sits.

export default function Gauge({ value, history, type, label = "forecast", size = 96 }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const v = value === null || value === undefined ? null : Math.max(0, Math.min(1, value));
  const angle = (p) => -90 + p * 360;
  const tick = (p) => {
    const a = (angle(p) * Math.PI) / 180;
    return { x1: 50 + (r - 5) * Math.cos(a), y1: 50 + (r - 5) * Math.sin(a), x2: 50 + (r + 5) * Math.cos(a), y2: 50 + (r + 5) * Math.sin(a) };
  };
  const t = history === null || history === undefined ? null : tick(history);

  return (
    <div className={`gauge gauge-${type}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="gauge-track" cx="50" cy="50" r={r} />
        {v !== null ? (
          <circle
            className="gauge-arc"
            cx="50"
            cy="50"
            r={r}
            strokeDasharray={`${Math.max(0.001, v) * c} ${c}`}
            transform="rotate(-90 50 50)"
            style={{ "--len": `${c}` }}
          />
        ) : null}
        {t ? <line className="gauge-tick" {...t} /> : null}
      </svg>
      <div className="gauge-center">
        <span className="gauge-num">{v === null ? "—" : `${Math.round(v * 100)}`}<small>%</small></span>
        <span className="gauge-label">{label}</span>
      </div>
    </div>
  );
}

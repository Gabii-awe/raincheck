// A slow, endless strip of every open market, like a trading floor board.

export default function Ticker({ items }) {
  if (!items.length) return null;
  const row = items.map((m) => {
    const f = m.forecast.error ? null : m.forecast.p;
    const up = f !== null && f > m.historical.p + 0.02;
    const down = f !== null && f < m.historical.p - 0.02;
    return (
      <span key={m.id} className="tick">
        <b>{m.townName}</b>
        <span className={`tick-type tt-${m.type}`}>{m.type === "dry" ? "DRY" : "HEAT"}</span>
        <span className="tick-price">{(m.initialPriceBps / 10000).toFixed(2)}</span>
        <span className={`tick-fc ${up ? "up" : down ? "down" : ""}`}>
          {up ? "▲" : down ? "▼" : "•"} {f === null ? "—" : `${Math.round(f * 100)}%`}
        </span>
      </span>
    );
  });
  return (
    <div className="ticker" aria-label="Open markets: opening price and forecast chance">
      <div className="ticker-track">
        <div className="ticker-row">{row}</div>
        <div className="ticker-row" aria-hidden="true">
          {row}
        </div>
      </div>
    </div>
  );
}

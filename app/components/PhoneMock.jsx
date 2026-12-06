// A phone showing Raincheck as a farmer would see it: one cover card built
// from live data, and the real latest result sliding in as a notification.

import Gauge from "./Gauge.jsx";
import { TypeIcon, CheckIcon } from "./Icons.jsx";
import { dateRange, pct } from "../format.js";

export default function PhoneMock({ m, paid }) {
  const price = m.initialPriceBps / 10000;
  const fp = m.forecast.error ? null : m.forecast.p;
  return (
    <div className="phone" aria-hidden="true">
      <div className="phone-screen">
        <div className="phone-notch" />
        <div className="phone-status">
          <span>9:41</span>
          <span className="phone-net">● devnet</span>
        </div>

        {paid ? (
          <div className="phone-toast">
            <span className="paid-icon">
              <CheckIcon />
            </span>
            <div>
              <b>Cover paid</b>
              <span>
                {paid.town} {dateRange(paid.start, paid.end)} · only {paid.value} mm
              </span>
            </div>
          </div>
        ) : null}

        <div className="phone-app">
          <p className="phone-hello">Your town</p>
          <h5>
            {m.townName}
            <span>{m.country}</span>
          </h5>

          <div className={`phone-card mcard-${m.type}`}>
            <div className="phone-card-top">
              <span className={`type-badge type-${m.type}`}>
                <TypeIcon type={m.type} />
              </span>
              <div>
                <b>{m.type === "dry" ? "Dry-week cover" : "Heat-week cover"}</b>
                <span>{dateRange(m.start, m.end)}</span>
              </div>
            </div>
            <div className="phone-core">
              <Gauge value={fp} history={m.historical.p} type={m.type} size={74} />
              <div>
                <span className="label">Price</span>
                <span className="phone-price">{price.toFixed(2)}</span>
                <span className="phone-sub">normal year {pct(m.historical.p)}</span>
              </div>
            </div>
            <div className="phone-calc">
              <span>Pay 10</span>
              <span className="arrow">→</span>
              <b>get ≈ {(10 / price).toFixed(1)} tUSD</b>
            </div>
            <div className="phone-btn">Buy cover</div>
          </div>
        </div>
      </div>
    </div>
  );
}

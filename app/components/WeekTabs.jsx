"use client";

import { useState } from "react";
import { OpenMarketCard, InPlayCard } from "./MarketCard.jsx";
import { TypeIcon } from "./Icons.jsx";
import { dateRange } from "../format.js";

const TYPES = [
  { type: "dry", title: "Dry-week cover", blurb: "Pays if the week’s rain stays under the line. For farmers waiting on planting rains." },
  { type: "heat", title: "Heat-week cover", blurb: "Pays if the week’s average high beats the town’s hottest-10% line." },
];

export default function WeekTabs({ weeks }) {
  const firstOpen = weeks.findIndex((w) => w.status === "open");
  const [active, setActive] = useState(firstOpen === -1 ? 0 : firstOpen);
  const order = weeks
    .map((_, i) => i)
    .sort((a, b) => (weeks[a].status === weeks[b].status ? a - b : weeks[a].status === "open" ? -1 : 1));
  const w = weeks[active];
  if (!w) return null;

  return (
    <section className="markets wrap" id="markets">
      <div className="section-head">
        <p className="eyebrow">Markets</p>
        <h2>
          Pick a week. <em>Pick a town.</em>
        </h2>
      </div>

      <div className="tabs" role="tablist" aria-label="Week">
        {order.map((i) => (
          <button
            key={weeks[i].start}
            role="tab"
            aria-selected={i === active}
            className={`tab ${i === active ? "on" : ""}`}
            onClick={() => setActive(i)}
          >
            <span className="tab-date">{dateRange(weeks[i].start, weeks[i].end)}</span>
            <span className={`tab-status st-${weeks[i].status}`}>
              <i /> {weeks[i].status === "open" ? "Open" : "In play"}
            </span>
          </button>
        ))}
      </div>

      {w.status === "in-play" ? (
        <p className="tab-note">This week has started, so cover is no longer sold. The numbers update as each day is measured.</p>
      ) : null}

      <div key={w.start} className="tab-panel">
        {TYPES.map((t) => {
          const list = w.towns.map((town) => town.markets.find((m) => m.type === t.type)).filter(Boolean);
          return (
            <div key={t.type} className="type-block">
              <div className="type-head">
                <span className={`type-badge type-${t.type}`}>
                  <TypeIcon type={t.type} />
                </span>
                <div>
                  <h3>{t.title}</h3>
                  <p>{t.blurb}</p>
                </div>
              </div>
              <div className="mgrid">
                {list.map((m, k) => (
                  <div key={m.id} className="mgrid-item" style={{ animationDelay: `${k * 70}ms` }}>
                    {w.status === "in-play" ? <InPlayCard m={m} /> : <OpenMarketCard m={m} />}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

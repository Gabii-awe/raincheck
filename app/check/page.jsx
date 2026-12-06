import settlements from "../../data/settlements.json";
import { TOWNS } from "../../lib/towns.cjs";
import Recompute from "./Recompute.jsx";
import { TypeIcon } from "../components/Icons.jsx";
import { dateRange, question, TYPE_LABEL } from "../format.js";

export const metadata = { title: "Check a result — Raincheck" };

const TOWN_ORDER = Object.keys(TOWNS);
const TYPE_ORDER = ["dry", "heat"];

// Newest week first, then towns and types in their usual order.
const sorted = [...settlements].sort(
  (a, b) =>
    b.start.localeCompare(a.start) ||
    TOWN_ORDER.indexOf(a.town) - TOWN_ORDER.indexOf(b.town) ||
    TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type),
);

export default function CheckPage() {
  return (
    <div className="wrap check-page">
      <section className="hero">
        <p className="eyebrow">Settlement</p>
        <h1>Check a result yourself.</h1>
        <p className="lede">
          Every market is settled from a fixed Open-Meteo address. The keeper writes a fingerprint (sha256) of the
          week’s numbers onchain. Press <em>Recompute</em> and your browser fetches the same numbers, makes the
          fingerprint again and compares, so you don’t have to take our word for the result.
        </p>
      </section>

      <div className="checks">
        {sorted.map((s) => (
          <article key={s.market} className={`card check check-${s.type}`}>
            <div className="check-head">
              <span className={`type-badge type-${s.type}`}>
                <TypeIcon type={s.type} />
              </span>
              <h3>
                {TOWNS[s.town].name} · {dateRange(s.start, s.end)}
                <small>{TYPE_LABEL[s.type]}</small>
              </h3>
              <span className={`verdict verdict-${s.outcome}`}>{s.outcome === "yes" ? "Cover paid" : "No payout"}</span>
            </div>
            <p className="check-q">
              {question(s)}? Result: <strong>{s.value} {s.unit}</strong> ({s.aggregate === "sum" ? "total" : "average"}
              ), so the answer is <strong>{s.outcome.toUpperCase()}</strong>.
            </p>
            <Recompute record={s} />
          </article>
        ))}
      </div>
    </div>
  );
}

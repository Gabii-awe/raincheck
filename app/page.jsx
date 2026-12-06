import Link from "next/link";
import markets from "../lib/markets.cjs";
import settlements from "../data/settlements.json";
import { TOWNS } from "../lib/towns.cjs";
import WeekTabs from "./components/WeekTabs.jsx";
import RainCanvas from "./components/RainCanvas.jsx";
import Futures from "./components/Futures.jsx";
import Ticker from "./components/Ticker.jsx";
import Reveal from "./components/Reveal.jsx";
import PhoneMock from "./components/PhoneMock.jsx";
import HistoryChart from "./components/HistoryChart.jsx";
import DecayCurve from "./components/DecayCurve.jsx";
import { TypeIcon, CheckIcon } from "./components/Icons.jsx";
import { dateRange, pct } from "./format.js";

export const dynamic = "force-dynamic";

// The open market where the forecast differs most from a normal year.
function headline(weeks) {
  const open = weeks.find((w) => w.status === "open");
  if (!open) return null;
  let best = null;
  for (const t of open.towns) {
    for (const m of t.markets) {
      if (m.forecast.error || m.forecast.p === null) continue;
      const gap = Math.abs(m.forecast.p - m.historical.p);
      if (!best || gap > best.gap) best = { m, gap };
    }
  }
  return best?.m ?? null;
}

function Signal({ m }) {
  const what = m.type === "dry" ? "a dry week" : "a heat week";
  return (
    <aside className={`signal signal-${m.type}`}>
      <div className="signal-top">
        <span className="live-dot" /> Biggest signal this week
      </div>
      <div className="signal-title">
        <span className={`type-badge type-${m.type}`}>
          <TypeIcon type={m.type} />
        </span>
        <div>
          <b>{m.townName}</b>
          <span>
            {m.country} · {dateRange(m.start, m.end)}
          </span>
        </div>
      </div>
      <p className="signal-text">
        Forecasts give {what} a <strong className={`hl-${m.type}`}>{pct(m.forecast.p)}</strong> chance. In a normal year
        it’s <strong>{pct(m.historical.p)}</strong>.
      </p>
      <Futures values={m.forecast.values} threshold={m.threshold} type={m.type} unit={m.unit} height={170} width={420} />
      <p className="signal-foot">
        Each dot is one of 31 forecast runs for the week. Lit dots are weeks where cover pays.
      </p>
    </aside>
  );
}

export default async function Home() {
  const now = new Date();
  const list = markets.withOnchain(await markets.withForecast(markets.openMarkets(now), now));
  const weeks = markets.groupByWeek(list, now).map((w) => ({
    ...w,
    towns: w.towns.map((t) => ({ ...t, markets: t.markets.map((m) => ({ ...m, country: t.country })) })),
  }));
  const top = headline(weeks);
  const openWeek = weeks.find((w) => w.status === "open");
  const tickerItems = openWeek ? openWeek.towns.flatMap((t) => t.markets) : [];
  const lastPaid = settlements.find((s) => s.outcome === "yes" && s.type === "dry");
  const example = lastPaid ?? settlements[0];
  const openMarkets = openWeek ? openWeek.towns.flatMap((t) => t.markets) : [];
  const phoneMarket = openMarkets.find((m) => m.town === "lilongwe" && m.type === "dry") ?? openMarkets[0];
  const histMarket = phoneMarket;
  const paidForPhone = lastPaid ? { town: TOWNS[lastPaid.town].name, start: lastPaid.start, end: lastPaid.end, value: lastPaid.value } : null;

  return (
    <>
      <section className="hero4">
        <RainCanvas intensity={0.55} />
        <div className="hero-fade" aria-hidden="true" />
        <div className="wrap hero-center">
          <p className="pill-eyebrow">
            <span className="live-dot" /> Live forecasts · Lilongwe · Harare · Lusaka
          </p>
          <h1>
            No rain? <em>You still get paid.</em>
          </h1>
          <p className="lede">
            Cover for a dry week or a heat wave, for a few cents on the dollar. A market on Solana sets the price. Public
            weather data decides who gets paid, and anyone can check it.
          </p>
          <div className="hero-cta">
            <a className="btn btn-lg btn-glow" href="#markets">
              See this week’s cover
            </a>
            <Link className="btn btn-lg btn-ghost" href="/demo">
              Watch a week settle in 6 min
            </Link>
          </div>
        </div>

        <div className="wrap stage">
          <div className="stage-frame">
            {top ? <Signal m={top} /> : null}
            {phoneMarket ? <PhoneMock m={phoneMarket} paid={paidForPhone} /> : null}
            <div className="chip chip-a">
              <span className="chip-ok">✓</span> sha256 match · {example ? `${TOWNS[example.town].name} ${dateRange(example.start, example.end)}` : "recomputed"}
            </div>
            <div className="chip chip-b">
              <span className="chip-dots">
                <i />
                <i />
                <i />
              </span>
              31 forecast runs · updated daily
            </div>
            <div className="chip chip-c">
              <span className="chip-sol">◎</span> Settles in one Solana transaction
            </div>
          </div>
        </div>

        <dl className="stats wrap">
          <div>
            <dt>30 yrs</dt>
            <dd>of weather behind every price</dd>
          </div>
          <div>
            <dt>450</dt>
            <dd>past weeks per market</dd>
          </div>
          <div>
            <dt>31</dt>
            <dd>forecast runs, updated daily</dd>
          </div>
          <div>
            <dt>1 tx</dt>
            <dd>settles a market with its proof</dd>
          </div>
        </dl>
      </section>

      <Ticker items={tickerItems} />

      {lastPaid ? (
        <div className="wrap">
          <Reveal>
            <Link href="/check" className="paid-strip">
              <span className="paid-icon">
                <CheckIcon />
              </span>
              <span>
                <strong>Latest payout.</strong> {TOWNS[lastPaid.town].name}, {dateRange(lastPaid.start, lastPaid.end)}: only{" "}
                {lastPaid.value} {lastPaid.unit} of rain fell, so dry-week cover paid out.
              </span>
              <span className="paid-link">Check it yourself →</span>
            </Link>
          </Reveal>
        </div>
      ) : null}

      <WeekTabs weeks={weeks} />

      {histMarket ? (
        <section className="bento-sec wrap">
          <Reveal className="section-head">
            <p className="eyebrow">Why the price is fair</p>
            <h2>
              Three sources. <em>One price.</em>
            </h2>
          </Reveal>
          <div className="bento">
            <Reveal className="tile tile-wide">
              <div className="tile-head">
                <span className="tile-kicker">History</span>
                <h3>30 years of weeks like this one</h3>
                <p>
                  {histMarket.historical.yes} of {histMarket.historical.n} past weeks around {dateRange(histMarket.start, histMarket.end)} in{" "}
                  {histMarket.townName} had less than {histMarket.threshold} mm of rain. That share, {pct(histMarket.historical.p)}, is the
                  opening price.
                </p>
              </div>
              <HistoryChart histogram={histMarket.histogram} threshold={histMarket.threshold} type={histMarket.type} unit={histMarket.unit} />
            </Reveal>
            <Reveal className="tile" delay={80}>
              <div className="tile-head">
                <span className="tile-kicker">Forecast</span>
                <h3>31 runs, refreshed daily</h3>
                <p>The GFS ensemble plays the week out 31 times. The share that pay is the forecast odds.</p>
              </div>
              {top ? <Futures values={top.forecast.values} threshold={top.threshold} type={top.type} unit={top.unit} height={130} width={320} compact /> : null}
            </Reveal>
            <Reveal className="tile" delay={80}>
              <div className="tile-head">
                <span className="tile-kicker">Proof</span>
                <h3>Check it in your browser</h3>
                <p>Your browser fetches the same numbers, hashes them, and compares with the fingerprint onchain.</p>
              </div>
              {example ? (
                <div className="hash-box">
                  <span className="hash-ok">✓ match</span>
                  <code>{example.sha256.slice(0, 32)}</code>
                  <code>{example.sha256.slice(32)}</code>
                </div>
              ) : null}
            </Reveal>
            <Reveal className="tile tile-wide" delay={160}>
              <div className="tile-head">
                <span className="tile-kicker">Market</span>
                <h3>Priced by the PREDICT pm-AMM</h3>
                <p>
                  Traders move the price between history and forecast. The pool gets shallower as the week runs out, on a
                  √(time left) curve, so late trades follow the weather.
                </p>
              </div>
              <DecayCurve />
            </Reveal>
          </div>
        </section>
      ) : null}

      <section className="pipeline-sec wrap">
        <Reveal className="section-head">
          <p className="eyebrow">Settlement</p>
          <h2>
            No claims adjuster. <em>Just the numbers.</em>
          </h2>
          <p className="section-lede">
            On the Monday after the week ends, the keeper does four things, and you can check every one of them.
          </p>
        </Reveal>
        <div className="pipeline">
          {[
            { n: "01", t: "Fetch", d: "Reads the week from one fixed Open-Meteo address, chosen before the market opened." },
            { n: "02", t: "Fingerprint", d: "Hashes the dates and values with sha256. Same numbers, same fingerprint, every time." },
            { n: "03", t: "Write onchain", d: "The memo and the market’s resolution go into one Solana transaction." },
            { n: "04", t: "Pay out", d: "Cover holders on the winning side claim from the pm-AMM pool." },
          ].map((s, i) => (
            <Reveal key={s.n} className="pstep" delay={i * 90}>
              <span className="pstep-n">{s.n}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </Reveal>
          ))}
        </div>
        {example ? (
          <Reveal className="memo">
            <div className="memo-head">
              <span>Example memo</span>
              <span className="memo-tag">{example.onchain ? "onchain" : "dry run"}</span>
            </div>
            <code>{example.memo}</code>
          </Reveal>
        ) : null}
      </section>
      <section className="wrap">
        <Reveal className="cta-band">
          <h2>
            Next week’s cover closes <em>Sunday at midnight.</em>
          </h2>
          <p>Pick a town, pick an amount, and let the weather decide.</p>
          <a className="btn btn-lg btn-glow" href="#markets">
            Choose your cover
          </a>
        </Reveal>
      </section>
    </>
  );
}

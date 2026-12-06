"use client";

// Watch it settle: one shared six-minute market on a week that already happened.
// Buy cover, watch the clock, see the keeper settle it from the weather data,
// recompute the proof, claim.

import { useCallback, useEffect, useRef, useState } from "react";
import { BuyBox } from "../components/MarketCard.jsx";
import { useWallet, fmtMoney } from "../components/Wallet.jsx";
import Recompute from "../check/Recompute.jsx";
import { dateRange, pct } from "../format.js";

async function call(path, body) {
  const res = await fetch(`/api/${path}`, body !== undefined ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

// The server runs as several copies, each caching the market list for a few
// seconds, so a poll can answer with an older view than the page already has.
// Keep the newer one: a later market, or the same market further along.
const RANK = { none: 0, open: 1, closed: 2, settled: 3 };
function newer(prev, next) {
  if (!prev?.address) return next;
  if (!next.address) return next.now - prev.endTs > 30 * 60 ? next : prev;
  if (next.address !== prev.address) return next.startTs >= prev.startTs ? next : prev;
  return RANK[next.phase] >= RANK[prev.phase] ? next : { ...prev, now: next.now };
}

const mmss = (s) => {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Clock({ left, total }) {
  const r = 86;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div className="clock">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="clock-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a6f7d2" />
            <stop offset="1" stopColor="#4cc8ff" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r={r} className="clock-track" />
        <circle
          cx="100"
          cy="100"
          r={r}
          className="clock-arc"
          stroke="url(#clock-g)"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          transform="rotate(-90 100 100)"
        />
      </svg>
      <div className="clock-face">
        <span className="clock-num">{mmss(left)}</span>
        <span className="clock-lbl">{left > 0 ? "until it closes" : "closed"}</span>
      </div>
    </div>
  );
}

const STEPS = ["Market opens", "Buy cover", "Clock runs out", "Settled from the data", "Claim"];

function Steps({ at }) {
  return (
    <ol className="steps">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? "done" : i === at ? "now" : ""}>
          <span className="step-dot">{i < at ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

const SETTLE_LINES = [
  "Fetching Nov 23–29 from Open-Meteo…",
  "Fingerprinting the numbers with sha256…",
  "Writing the memo and the result onchain…",
];

export default function DemoClient({ initial }) {
  const w = useWallet();
  const [s, setS] = useState(initial);
  const [skew, setSkew] = useState(0); // server clock minus ours, in seconds
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [proof, setProof] = useState(null);
  const [line, setLine] = useState(0);
  const [amount, setAmount] = useState(10);
  const settleTried = useRef(null);

  const load = useCallback(async () => {
    try {
      const next = await call("demo");
      setSkew(next.now - Date.now() / 1000);
      setS((prev) => newer(prev, next));
    } catch {}
  }, []);

  useEffect(() => {
    setSkew(initial.now - Date.now() / 1000);
    const t = setInterval(load, 4000);
    const tick = setInterval(() => setNow(Date.now() / 1000), 250);
    return () => {
      clearInterval(t);
      clearInterval(tick);
    };
  }, [load, initial.now]);

  const left = s.endTs ? s.endTs - (now + skew) : 0;

  // When the clock runs out, ask the keeper to settle (anyone may), then fetch the proof.
  // Re-renders don't cancel this; only leaving the page does.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const wRef = useRef(w);
  wRef.current = w;
  const closed = left <= -8; // the server settles from close + 5 s; leave room for clock drift
  useEffect(() => {
    const due = (s.phase === "open" && closed) || s.phase === "closed" || (s.phase === "settled" && !proof);
    if (!due || !s.address || settleTried.current === s.address) return;
    settleTried.current = s.address;
    const address = s.address;
    (async () => {
      for (let i = 0; i < 8 && mounted.current; i++) {
        try {
          const p = await call("demo/settle", { market: address });
          if (!mounted.current) return;
          setProof(p);
          await load();
          wRef.current?.refresh();
          return;
        } catch (e) {
          if (!/hasn't closed/.test(e.message)) setErr(e.message);
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
      settleTried.current = null;
    })();
  }, [s.phase, s.address, closed, proof, load]);

  // Cycle the "what the keeper is doing" lines while settling.
  const settling = s.address && !proof && (s.phase === "closed" || (s.phase === "open" && left <= 0));
  useEffect(() => {
    if (!settling) return;
    const t = setInterval(() => setLine((l) => Math.min(l + 1, SETTLE_LINES.length - 1)), 2200);
    return () => clearInterval(t);
  }, [settling]);

  const lastAddr = useRef(initial.address);
  useEffect(() => {
    if (lastAddr.current === s.address) return;
    lastAddr.current = s.address;
    settleTried.current = null;
    setProof(null);
    setLine(0);
    setErr(null);
  }, [s.address]);

  const start = async () => {
    setBusy("start");
    setErr(null);
    try {
      const next = await call("demo", null);
      setSkew(next.now - Date.now() / 1000);
      setS(next);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const held = w?.account?.positions.find((p) => p.address === s.address);
  const [claimed, setClaimed] = useState(null);
  const claim = async () => {
    setBusy("claim");
    setErr(null);
    try {
      const built = await w.prepare("claim", { market: s.address });
      const r = await w.send(built);
      setClaimed({ amount: built.claim.amount, url: r.url, address: s.address });
      w.notify({ title: `Claimed ${fmtMoney(built.claim.amount)} tUSD`, text: "Your cover paid out.", url: r.url });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const total = s.endTs && s.startTs ? s.endTs - s.startTs : 360;
  const at =
    s.phase === "none" ? 0 : s.phase === "settled" && proof ? (claimed ? 5 : 4) : settling || s.phase === "settled" ? 3 : left <= 0 ? 2 : held ? 2 : 1;
  const m = s.address ? { onchain: { address: s.address, url: s.url }, townName: s.town, type: s.type } : null;
  const line10 = `under ${s.threshold} ${s.unit} of rain`;

  return (
    <div className="demo">
      <Steps at={at} />

      <div className="demo-grid">
        <section className="demo-card mcard-dry">
          <header className="demo-card-head">
            <div>
              <span className="tile-kicker">Demo market</span>
              <h3>
                {s.town}, {dateRange(s.start, s.end)}
              </h3>
              <p>Pays if the week had {line10}.</p>
            </div>
            {s.address ? (
              <a className="pool-link" href={s.url} target="_blank" rel="noreferrer">
                {s.address.slice(0, 4)}…{s.address.slice(-4)} ↗
              </a>
            ) : null}
          </header>

          {s.phase === "none" ? (
            <div className="demo-empty">
              <p>
                No demo market is running. Open one: it starts at the 30-year odds ({pct(s.historical.p)}) with 500 tUSD in the
                pool, and closes in six minutes.
              </p>
              <button className="btn btn-lg btn-glow" disabled={busy === "start"} onClick={start}>
                {busy === "start" ? "Opening on Solana…" : "Open a demo market"}
              </button>
            </div>
          ) : (
            <>
              <div className="demo-price">
                <div>
                  <span className="label">{s.phase === "settled" ? "Result" : "Cover price"}</span>
                  <span className={`price-num ${s.phase === "settled" ? "demo-result" : ""}`}>
                    {s.phase === "settled" ? (s.outcome === "yes" ? "Paid out" : "No payout") : s.price != null ? s.price.toFixed(2) : "…"}
                  </span>
                  <span className="price-unit">
                    {s.phase === "settled" ? `${s.outcome === "yes" ? "1.00" : "0.00"} tUSD per cover` : `opened at ${pct(s.historical.p)}, the 30-year odds`}
                  </span>
                </div>
                <Clock left={left} total={total} />
              </div>

              {s.phase === "open" && left > 0 ? (
                <>
                  <div className="calc demo-calc">
                    <div className="calc-top">
                      <span>You pay</span>
                      <span className="calc-pay">
                        {amount} <small>tUSD</small>
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={amount}
                      onChange={(e) => setAmount(Number(e.target.value))}
                      className="slider slider-dry"
                      style={{ "--fill": `${(amount / 50) * 100}%` }}
                      aria-label="Amount of cover to buy, in tUSD"
                    />
                  </div>
                  <BuyBox m={m} amount={amount} lineText={line10} />
                </>
              ) : null}

              {settling ? (
                <div className="settling">
                  <span className="spinner" aria-hidden="true" />
                  <div>
                    <b>The keeper is settling it</b>
                    <span>{SETTLE_LINES[line]}</span>
                  </div>
                </div>
              ) : null}

              {s.phase === "settled" && claimed?.address === s.address ? (
                <div className="claimed">
                  <b>+{fmtMoney(claimed.amount)} tUSD</b>
                  <span>
                    Paid to your wallet.{" "}
                    <a href={claimed.url} target="_blank" rel="noreferrer">
                      View the claim ↗
                    </a>
                  </span>
                </div>
              ) : s.phase === "settled" ? (
                held ? (
                  held.claimable ? (
                    <button className="btn btn-lg btn-glow btn-block" disabled={busy === "claim"} onClick={claim}>
                      {busy === "claim" ? "Claiming…" : `Claim ${fmtMoney(held.cover)} tUSD`}
                    </button>
                  ) : (
                    <p className="demo-note">This week didn’t pay, so there is nothing to claim.</p>
                  )
                ) : (
                  <div className="demo-again">
                    <p className="demo-note">{w?.conn ? "This wallet holds no cover in this round (or it was already claimed)." : "Connect a wallet to take part in the next round."}</p>
                    <button className="btn btn-ghost" disabled={busy === "start"} onClick={start}>
                      {busy === "start" ? "Opening…" : "Run it again"}
                    </button>
                  </div>
                )
              ) : null}
            </>
          )}
          {err ? <p className="buy-err">{err}</p> : null}
        </section>

        <section className="demo-side">
          {proof ? (
            <div className="proof">
              <span className="tile-kicker">Settled from the data</span>
              <h3>
                {proof.value} {proof.unit} of rain fell.{" "}
                <em>{proof.outcome === "yes" ? "Cover pays." : "No payout."}</em>
              </h3>
              <p className="demo-note">
                The keeper fetched the week from Open-Meteo, hashed it, and wrote the result and the hash in one Solana
                transaction{proof.onchain ? (
                  <>
                    {" "}
                    (
                    <a href={proof.onchain.url} target="_blank" rel="noreferrer">
                      view it ↗
                    </a>
                    )
                  </>
                ) : null}
                . Press Recompute to check it from your browser.
              </p>
              <Recompute record={proof} />
            </div>
          ) : (
            <div className="explain">
              <span className="tile-kicker">What you’re watching</span>
              <h3>A real week, replayed in six minutes.</h3>
              <ol>
                <li>
                  <b>The market doesn’t know the answer.</b> It opens at the 30-year odds that {s.town} gets {line10} in a week like
                  this: {pct(s.historical.p)}.
                </li>
                <li>
                  <b>You buy cover with test dollars.</b> Raincheck pays the network fee, so you need no SOL.
                </li>
                <li>
                  <b>When the clock hits zero</b>, the keeper fetches what actually fell from Open-Meteo, fingerprints it, and
                  settles the market onchain.
                </li>
                <li>
                  <b>If it was a dry week, your cover pays.</b> Claim it, and recompute the proof yourself.
                </li>
              </ol>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

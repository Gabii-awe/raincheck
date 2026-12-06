"use client";

import { useState } from "react";
import Gauge from "./Gauge.jsx";
import Futures from "./Futures.jsx";
import { TypeIcon } from "./Icons.jsx";
import { pct, dateRange } from "../format.js";
import { useWallet, fmtMoney } from "./Wallet.jsx";

function fmt(n) {
  return n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(1).replace(/\.0$/, "");
}

// How the forecast compares with a normal year, in plain words.
function compare(history, forecast) {
  if (forecast === null || forecast === undefined) return null;
  const d = forecast - history;
  if (Math.abs(d) < 0.08) return { tone: "same", text: "Close to a normal year" };
  return d > 0 ? { tone: "up", text: "More likely than usual" } : { tone: "down", text: "Less likely than usual" };
}

function lineText(m) {
  return m.type === "dry" ? `under ${m.threshold} mm of rain` : `average high above ${m.threshold} °C`;
}

function Head({ m }) {
  return (
    <header className="mcard-head">
      <div>
        <h4>{m.townName}</h4>
        <span className="mcard-sub">
          {m.country} · {lineText(m)}
        </span>
      </div>
      <span className={`type-badge type-${m.type}`}>
        <TypeIcon type={m.type} />
      </span>
    </header>
  );
}

// Buy cover: build on the server, show the exact quote, then sign and send.
export function BuyBox({ m, amount, lineText }) {
  const w = useWallet();
  const [step, setStep] = useState({ s: "idle" });
  const address = m.onchain?.address;
  const held = w?.account?.positions.find((p) => p.address === address);
  const short = w?.conn && w.account && w.account.tusd < amount;

  if (!address) {
    return (
      <button className="btn btn-block btn-soon" disabled>
        Buy cover <span>not open on devnet yet</span>
      </button>
    );
  }

  const fail = (e) => setStep({ s: "idle", err: e.message || "Something went wrong" });

  const start = async () => {
    if (!w.conn) return w.setSheet("connect");
    setStep({ s: "building" });
    try {
      setStep({ s: "confirm", built: await w.prepare("buy", { market: address, amount }) });
    } catch (e) {
      fail(e);
    }
  };

  const confirm = async () => {
    const built = step.built;
    setStep({ s: "sending", built });
    try {
      const r = await w.send(built);
      setStep({ s: "done", url: r.url, get: built.quote.get });
      w.notify({ title: "You’re covered", text: `${m.townName}: pays ≈${fmtMoney(built.quote.get)} tUSD if it happens.`, url: r.url });
    } catch (e) {
      fail(e);
    }
  };

  const topUp = async () => {
    setStep({ s: "faucet" });
    try {
      await w.faucet();
      setStep({ s: "idle" });
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div className="buy">
      {held ? (
        <p className="held">
          <span className="live-dot" />
          <span>
            You hold cover paying <b>{fmtMoney(held.cover)} tUSD</b> if it happens
          </span>
        </p>
      ) : null}

      {step.s === "confirm" || step.s === "sending" ? (
        <div className="confirm">
          <div className="confirm-row">
            <span>You pay</span>
            <b>{fmtMoney(step.built.quote.pay)} tUSD</b>
          </div>
          <div className="confirm-row">
            <span>Paid out if {lineText}</span>
            <b className="confirm-get">≈ {fmtMoney(step.built.quote.get)} tUSD</b>
          </div>
          <div className="confirm-row confirm-small">
            <span>Pool fee {fmtMoney(step.built.quote.fee)} · network fee paid by Raincheck</span>
            <span>
              {step.built.quote.priceBefore.toFixed(2)} → {step.built.quote.priceAfter.toFixed(2)}
            </span>
          </div>
          <div className="confirm-btns">
            <button className="btn btn-ghost" disabled={step.s === "sending"} onClick={() => setStep({ s: "idle" })}>
              Cancel
            </button>
            <button className="btn btn-glow" disabled={step.s === "sending"} onClick={confirm}>
              {step.s === "sending" ? (w.conn.kind === "test" ? "Sending…" : "Check your wallet…") : "Confirm"}
            </button>
          </div>
        </div>
      ) : short ? (
        <button className="btn btn-block btn-glow" disabled={step.s === "faucet"} onClick={topUp}>
          {step.s === "faucet" ? "Sending test dollars…" : "Get 100 test dollars first"}
        </button>
      ) : (
        <button className="btn btn-block btn-buy" disabled={step.s === "building"} onClick={start}>
          {step.s === "building" ? "Getting a price…" : step.s === "done" ? "Buy more cover" : `Buy ${amount} tUSD of cover`}
        </button>
      )}

      {step.err ? <p className="buy-err">{step.err}</p> : null}
      {step.s === "done" ? (
        <a className="pool-link" href={step.url} target="_blank" rel="noreferrer">
          ✓ Bought · view transaction ↗
        </a>
      ) : (
        <a className="pool-link" href={m.onchain.url} target="_blank" rel="noreferrer">
          <span className="live-dot" /> Pool live on devnet · {address.slice(0, 4)}…{address.slice(-4)} ↗
        </a>
      )}
    </div>
  );
}

export function OpenMarketCard({ m }) {
  const [amount, setAmount] = useState(10);
  const w = useWallet();
  const live = m.onchain ? w?.prices?.[m.onchain.address]?.price : null;
  const price = live ?? m.initialPriceBps / 10000;
  const f = m.forecast;
  const fp = f.error ? null : f.p;
  const cmp = compare(m.historical.p, fp);
  const payout = amount / price;
  const fill = `${amount}%`;

  return (
    <article className={`mcard mcard-${m.type}`}>
      <div className="mcard-glow" aria-hidden="true" />
      <Head m={m} />

      <div className="mcard-core">
        <Gauge value={fp} history={m.historical.p} type={m.type} />
        <div className="mcard-price">
          <span className="label">
            Cover price {live != null ? <em className="live-tag">live</em> : null}
          </span>
          <span className="price-num">{price.toFixed(2)}</span>
          <span className="price-unit">tUSD per 1.00 payout</span>
          <span className="hist">
            <i className="tick-mark" /> Normal year {pct(m.historical.p)}
          </span>
        </div>
      </div>

      {cmp ? <p className={`compare compare-${cmp.tone}`}>{cmp.text}</p> : null}

      {f.values?.length ? (
        <div className="mcard-futures">
          <div className="mf-head">
            <span>31 forecast runs</span>
            <span>
              <b>{f.yes}</b> pay out
            </span>
          </div>
          <Futures values={f.values} threshold={m.threshold} type={m.type} unit={m.unit} height={104} width={300} compact />
        </div>
      ) : null}

      <div className="calc">
        <div className="calc-top">
          <span>You pay</span>
          <span className="calc-pay">
            {amount} <small>tUSD</small>
          </span>
        </div>
        <input
          type="range"
          min="1"
          max="100"
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          className={`slider slider-${m.type}`}
          style={{ "--fill": fill }}
          aria-label="Amount of cover to buy, in tUSD"
        />
        <div className="calc-out">
          <span>You get if it happens</span>
          <span className="calc-get">
            ≈ {fmt(payout)} <small>tUSD</small>
          </span>
        </div>
        <p className="calc-note">
          {dateRange(m.start, m.end)} · at {live != null ? "the live" : "the opening"} price, before the 2% pool fee
        </p>
      </div>

      <BuyBox m={m} amount={amount} lineText={lineText(m)} />
    </article>
  );
}

export function InPlayCard({ m }) {
  const f = m.forecast;
  const days = f.observedDays ?? 0;
  const obs = f.observed ?? [];
  const sofar = obs.length ? (m.type === "dry" ? obs.reduce((a, b) => a + b, 0) : obs.reduce((a, b) => a + b, 0) / obs.length) : null;
  const decided = m.type === "dry" && sofar !== null && sofar >= m.threshold;

  return (
    <article className={`mcard mcard-${m.type} mcard-play`}>
      <div className="mcard-glow" aria-hidden="true" />
      <Head m={m} />
      <div className="mcard-core">
        <Gauge value={f.error ? null : f.p} history={m.historical.p} type={m.type} label="now" />
        <div className="mcard-price">
          <span className="label">So far</span>
          <span className="price-num">
            {sofar === null ? "—" : m.type === "dry" ? fmt(sofar) : sofar.toFixed(1)}
            <small>{m.type === "dry" ? " mm" : " °C"}</small>
          </span>
          <div className="days" aria-label={`${days} of 7 days measured`}>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className={i < days ? "day done" : "day"} />
            ))}
          </div>
          <span className="price-unit">{days} of 7 days measured</span>
        </div>
      </div>
      {decided ? (
        <p className="compare compare-down">Already past {m.threshold} mm: this week can’t end dry.</p>
      ) : (
        <p className="compare compare-same">Opened at {pct(m.historical.p)}. The rest of the week is still forecast.</p>
      )}
    </article>
  );
}

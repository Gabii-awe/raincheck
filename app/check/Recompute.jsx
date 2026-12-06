"use client";

import { useState } from "react";
import settle from "../../lib/settle.cjs";
import { shortDate } from "../format.js";

const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

function Bars({ time, values, unit, threshold, type }) {
  // Rain starts at 0. Temperature starts a little below the lowest day, with the line drawn in.
  const lo = type === "heat" ? Math.floor(Math.min(...values, threshold) - 2) : 0;
  const hi = Math.max(...values, type === "heat" ? threshold : 1) + (type === "heat" ? 1 : 0);
  const frac = (v) => Math.max(0.02, (v - lo) / (hi - lo));
  const h = (v) => `${frac(v) * 100}%`;
  return (
    <div className="bars" role="img" aria-label={`Daily values: ${values.join(", ")} ${unit}`}>
      {type === "heat" ? (
        <div className="bars-line" style={{ bottom: `calc(var(--label-h) + var(--track-h) * ${frac(threshold)})` }}>
          <span>line {threshold} {unit}</span>
        </div>
      ) : null}
      {values.map((v, i) => (
        <div key={time[i]} className="bar-col">
          <div className="bar-val">{v}</div>
          <div className="bar-track">
            <div className={`bar bar-${type}`} style={{ height: h(v) }} />
          </div>
          <div className="bar-day">{shortDate(time[i]).split(" ")[1]}</div>
        </div>
      ))}
    </div>
  );
}

export default function Recompute({ record }) {
  const [state, setState] = useState({ phase: "idle" });
  const snap = JSON.parse(record.snapshot);

  async function run() {
    setState({ phase: "running" });
    try {
      const { townId, typeId, startDate } = parseId(record.market);
      // 1. The published snapshot: does it hash to the onchain fingerprint and give the same outcome?
      const published = await settle.verifySnapshot({
        snapshot: record.snapshot,
        memo: record.memo,
        threshold: record.threshold,
      });
      // 2. A fresh fetch from Open-Meteo, straight from this browser.
      const res = await fetch(record.source);
      if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
      const fresh = await settle.settleFromResponse({
        townId,
        typeId,
        startDate,
        threshold: record.threshold,
        json: await res.json(),
      });
      setState({ phase: "done", published, fresh });
    } catch (err) {
      setState({ phase: "error", message: err.message });
    }
  }

  return (
    <div className="recompute">
      <Bars time={snap.time} values={snap.values} unit={record.unit} threshold={record.threshold} type={record.type} />
      <dl className="facts">
        <dt>Source</dt>
        <dd>
          <a href={record.source} target="_blank" rel="noreferrer" className="mono">
            archive-api.open-meteo.com/…{record.start}…{record.end}
          </a>
        </dd>
        <dt>Fingerprint</dt>
        <dd className="mono" title={record.sha256}>
          {short(record.sha256)}
        </dd>
        <dt>Onchain memo</dt>
        <dd>
          {record.onchain ? (
            <a href={record.onchain.url} target="_blank" rel="noreferrer">
              view transaction ↗
            </a>
          ) : (
            <span className="muted">dry run, not posted yet</span>
          )}
          {record.onchain?.demo ? <span className="muted"> · 6-minute demo market</span> : null}
        </dd>
      </dl>

      <button className="btn btn-secondary" onClick={run} disabled={state.phase === "running"}>
        {state.phase === "running" ? "Recomputing…" : "Recompute in my browser"}
      </button>

      {state.phase === "error" ? <p className="result result-bad">Could not recompute: {state.message}</p> : null}
      {state.phase === "done" ? <Result record={record} {...state} /> : null}
    </div>
  );
}

function Result({ record, published, fresh }) {
  const freshMatch = fresh.sha256 === record.sha256;
  return (
    <ul className="result-list">
      <li className={published.hashOk && published.outcomeOk ? "ok" : "bad"}>
        Published numbers {published.hashOk ? "match the fingerprint" : "do NOT match the fingerprint"} and give{" "}
        {published.outcome.toUpperCase()}.
      </li>
      <li className={freshMatch ? "ok" : fresh.outcome === record.outcome ? "warn" : "bad"}>
        {freshMatch ? (
          <>Fresh fetch from Open-Meteo: same numbers, same fingerprint ({short(fresh.sha256)}).</>
        ) : (
          <>
            Fresh fetch differs ({fresh.value} {record.unit}, fingerprint {short(fresh.sha256)}). Open-Meteo has revised
            this week since settlement; the outcome is {fresh.outcome === record.outcome ? "still" : "now"}{" "}
            {fresh.outcome.toUpperCase()}.
          </>
        )}
      </li>
    </ul>
  );
}

function parseId(id) {
  const m = /^([a-z]+)-([a-z]+)-(\d{4}-\d{2}-\d{2})$/.exec(id);
  return { townId: m[1], typeId: m[2], startDate: m[3] };
}

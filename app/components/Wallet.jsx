"use client";

// Wallets for Raincheck. Two ways in:
//  - any Wallet Standard wallet (Phantom, Solflare, Backpack) on devnet, or
//  - a test wallet: a key made in this browser and kept in localStorage, for
//    people with nothing installed. It only ever holds test dollars.
// Either way the user never needs SOL: /api/buy and /api/claim return a
// transaction the keeper has already signed as fee payer; the wallet adds its
// signature and /api/submit sends it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import { Buffer } from "buffer";
import { Keypair, Transaction } from "@solana/web3.js";

const TEST_KEY = "raincheck.testWallet";
const LAST_KEY = "raincheck.lastWallet";
const CHAIN = "solana:devnet";
const Ctx = createContext(null);

export const useWallet = () => useContext(Ctx);

const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const explorerTx = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

function usable(w) {
  return w.features["standard:connect"] && w.features["solana:signTransaction"] && w.chains.some((c) => c.startsWith("solana:"));
}

async function api(path, body) {
  const res = await fetch(`/api/${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

function testKeypair(create) {
  const raw = localStorage.getItem(TEST_KEY);
  if (raw) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  if (!create) return null;
  const kp = Keypair.generate();
  localStorage.setItem(TEST_KEY, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

export function WalletProvider({ children }) {
  const [wallets, setWallets] = useState([]);
  const [conn, setConn] = useState(null); // { kind, name, icon, address, sign }
  const [account, setAccount] = useState(null);
  const [prices, setPrices] = useState({});
  const [sheet, setSheet] = useState(null); // null | "connect" | "account"
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((t) => {
    clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(null), t.error ? 6000 : 9000);
  }, []);

  // Installed wallets, including ones that register late.
  useEffect(() => {
    const { get, on } = getWallets();
    const update = () => setWallets(get().filter(usable));
    update();
    const offs = [on("register", update), on("unregister", update)];
    return () => offs.forEach((off) => off());
  }, []);

  // Live pool prices, every 30 s.
  useEffect(() => {
    let alive = true;
    const load = () => api("prices").then((p) => alive && setPrices(p)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const useTest = useCallback(() => {
    const kp = testKeypair(true);
    localStorage.setItem(LAST_KEY, "test");
    setConn({
      kind: "test",
      name: "Test wallet",
      address: kp.publicKey.toBase58(),
      sign: async (b64) => {
        const tx = Transaction.from(Buffer.from(b64, "base64"));
        tx.partialSign(kp);
        return tx.serialize().toString("base64");
      },
    });
  }, []);

  const useStandard = useCallback(async (w, silent = false) => {
    const { accounts } = await w.features["standard:connect"].connect(silent ? { silent: true } : undefined);
    const acct = accounts?.[0] ?? w.accounts?.[0];
    if (!acct) throw new Error("No account shared");
    localStorage.setItem(LAST_KEY, w.name);
    setConn({
      kind: "standard",
      name: w.name,
      icon: w.icon,
      address: acct.address,
      sign: async (b64) => {
        const [out] = await w.features["solana:signTransaction"].signTransaction({
          account: acct,
          transaction: new Uint8Array(Buffer.from(b64, "base64")),
          chain: CHAIN,
        });
        return Buffer.from(out.signedTransaction).toString("base64");
      },
    });
  }, []);

  // Reconnect to whatever was used last, without a prompt.
  useEffect(() => {
    if (conn) return;
    const last = localStorage.getItem(LAST_KEY);
    if (last === "test" && testKeypair(false)) useTest();
    else if (last) {
      const w = wallets.find((x) => x.name === last);
      if (w) useStandard(w, true).catch(() => {});
    }
  }, [wallets, conn, useTest, useStandard]);

  const refresh = useCallback(async () => {
    if (!conn) return setAccount(null);
    try {
      setAccount(await api(`account?owner=${conn.address}`));
    } catch {}
  }, [conn]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const disconnect = useCallback(() => {
    localStorage.removeItem(LAST_KEY);
    setConn(null);
    setAccount(null);
    setSheet(null);
  }, []);

  const faucet = useCallback(async () => {
    const r = await api("faucet", { owner: conn.address });
    await refresh();
    notify({ title: `+${r.amount} test dollars`, text: "Sent by the Raincheck keeper.", url: r.url });
    return r;
  }, [conn, refresh, notify]);

  // Build on the server, sign here, send through the relay.
  const prepare = useCallback((kind, body) => api(kind, { owner: conn.address, ...body }), [conn]);
  const send = useCallback(
    async (built) => {
      const signed = await conn.sign(built.tx);
      const r = await api("submit", { tx: signed });
      api("prices").then(setPrices).catch(() => {});
      await refresh();
      return r;
    },
    [conn, refresh],
  );

  const value = useMemo(
    () => ({ wallets, conn, account, prices, sheet, setSheet, useTest, useStandard, disconnect, refresh, faucet, prepare, send, notify }),
    [wallets, conn, account, prices, sheet, useTest, useStandard, disconnect, refresh, faucet, prepare, send, notify],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {sheet === "connect" ? <ConnectSheet /> : null}
      {sheet === "account" && conn ? <AccountSheet /> : null}
      {toast ? (
        <div className={`toast ${toast.error ? "toast-err" : ""}`} role="status">
          <b>{toast.title}</b>
          {toast.text ? <span>{toast.text}</span> : null}
          {toast.url ? (
            <a href={toast.url} target="_blank" rel="noreferrer">
              View on Solana Explorer ↗
            </a>
          ) : null}
        </div>
      ) : null}
    </Ctx.Provider>
  );
}

export function WalletButton() {
  const w = useWallet();
  if (!w) return null;
  if (!w.conn)
    return (
      <button className="wallet-btn" onClick={() => w.setSheet("connect")}>
        Connect
      </button>
    );
  return (
    <button className="wallet-btn wallet-on" onClick={() => w.setSheet("account")}>
      <span className="wallet-bal">{w.account ? `${fmtMoney(w.account.tusd)} tUSD` : "…"}</span>
      <span className="wallet-addr">{short(w.conn.address)}</span>
    </button>
  );
}

export function fmtMoney(n) {
  return (Math.floor(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function Sheet({ title, children }) {
  const w = useWallet();
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && w.setSheet(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [w]);
  return (
    <div className="sheet-back" onClick={() => w.setSheet(null)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="sheet-x" onClick={() => w.setSheet(null)} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ConnectSheet() {
  const w = useWallet();
  const [err, setErr] = useState(null);
  const pick = async (fn) => {
    setErr(null);
    try {
      await fn();
      w.setSheet(null);
    } catch (e) {
      setErr(e.message || "Couldn't connect");
    }
  };
  return (
    <Sheet title="Connect">
      <p className="sheet-lede">Everything here runs on Solana devnet with test dollars. You never pay a network fee: Raincheck covers it.</p>
      <button className="wallet-opt wallet-opt-test" onClick={() => pick(async () => w.useTest())}>
        <span className="wallet-ico">◎</span>
        <span>
          <b>Use a test wallet</b>
          <small>Nothing to install. Kept in this browser.</small>
        </span>
      </button>
      {w.wallets.map((x) => (
        <button key={x.name} className="wallet-opt" onClick={() => pick(() => w.useStandard(x))}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={x.icon} alt="" width="28" height="28" />
          <span>
            <b>{x.name}</b>
            <small>Switch it to devnet first</small>
          </span>
        </button>
      ))}
      {!w.wallets.length ? <p className="sheet-note">No wallet extension found. Phantom, Solflare and Backpack all work here once installed.</p> : null}
      {err ? <p className="sheet-err">{err}</p> : null}
    </Sheet>
  );
}

function label(id) {
  const [town, type, ...date] = id.split("-");
  return { town: town[0].toUpperCase() + town.slice(1), type, date: date.join("-") };
}

function AccountSheet() {
  const w = useWallet();
  const a = w.account;
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);

  const run = async (key, fn) => {
    setBusy(key);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const claim = (p) =>
    run(p.address, async () => {
      const built = await w.prepare("claim", { market: p.address });
      const r = await w.send(built);
      w.notify({ title: `Claimed ${fmtMoney(built.claim.amount)} tUSD`, text: "Your cover paid out.", url: r.url });
    });

  return (
    <Sheet title={w.conn.name}>
      <div className="acct-top">
        <div>
          <span className="label">Balance</span>
          <span className="acct-bal">
            {a ? fmtMoney(a.tusd) : "…"} <small>tUSD</small>
          </span>
        </div>
        <a className="acct-addr" href={`https://explorer.solana.com/address/${w.conn.address}?cluster=devnet`} target="_blank" rel="noreferrer">
          {short(w.conn.address)} ↗
        </a>
      </div>
      {a && a.tusd < 50 ? (
        <button className="btn btn-glow btn-block" disabled={busy === "faucet"} onClick={() => run("faucet", w.faucet)}>
          {busy === "faucet" ? "Sending…" : "Get 100 test dollars"}
        </button>
      ) : null}

      <h4 className="acct-h">Your cover</h4>
      {!a ? <p className="sheet-note">Loading…</p> : null}
      {a && !a.positions.length ? <p className="sheet-note">No cover yet. Pick a market below and buy some.</p> : null}
      <ul className="pos-list">
        {a?.positions.map((p) => {
          const l = label(p.id);
          const state = p.resolved ? (p.outcome === "yes" ? "Paid out" : "Didn’t pay") : "Open";
          return (
            <li key={p.address} className={`pos pos-${p.type || l.type}`}>
              <div>
                <b>
                  {l.town} {l.type === "dry" ? "dry week" : "heat week"}
                  {p.demo ? <em> demo</em> : null}
                </b>
                <small>
                  {l.date} · pays {fmtMoney(p.cover)} tUSD if it happens
                </small>
              </div>
              {p.claimable ? (
                <button className="btn btn-glow btn-sm" disabled={busy === p.address} onClick={() => claim(p)}>
                  {busy === p.address ? "Claiming…" : `Claim ${fmtMoney(p.cover)}`}
                </button>
              ) : (
                <span className={`pos-state pos-${state === "Open" ? "open" : state === "Paid out" ? "won" : "lost"}`}>
                  {state === "Open" && p.price != null ? `now ${p.price.toFixed(2)}` : state}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {err ? <p className="sheet-err">{err}</p> : null}
      <button className="link-btn" onClick={w.disconnect}>
        Disconnect
      </button>
      {w.conn.kind === "test" ? <p className="sheet-note">This test wallet lives in this browser only. Clearing site data removes it.</p> : null}
    </Sheet>
  );
}

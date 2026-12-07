# Raincheck

**Weather cover on Solana.** A farmer near Lilongwe can buy a payout that pays if next week stays dry. A trader in Harare can buy one that pays if the week is a heat wave. Prices come from the PREDICT pm-AMM. Settlement comes from public weather data that anyone can fetch again and check.

**Try it: [raincheck-chi.vercel.app](https://raincheck-chi.vercel.app)** (Solana devnet, test dollars). Tap **Connect → Use a test wallet**, get 100 free tUSD, buy cover. No wallet app or SOL needed. Or open [**/demo**](https://raincheck-chi.vercel.app/demo) to watch a market open, settle from the weather data, and pay out in six minutes.

**Watch:** [▶ 2-minute demo](https://drive.google.com/file/d/1niaw9eMOszEuLo6ug9kID0IIxQlmKV0O/view) · [3½-minute technical walkthrough](https://drive.google.com/file/d/1Fo7uoqL12YuJUHzQ-fGUbVutgTPoGOPq/view)

Built for the Solana Foundation *Perps and Prediction Markets* hackathon (Dec 2026), PREDICT pm-AMM track.

## How a market works

1. **One market = one town × one week × one question.** For example, `lilongwe-dry-2026-12-07`: will Lilongwe get **less than 10 mm** of rain from Mon Dec 7 to Sun Dec 13? `heat` markets ask whether the week's average daily high is **above** that town's 90th-percentile line for the season.
2. **Opening price = history.** The odds engine looks at every 7-day window within ±7 days of the same date over 30 years (1996–2025) and counts how often the answer was YES. That share seeds the pool's `initialPriceBps`.
3. **Live view = forecast.** Days already past come from the archive. The rest come from 31 GFS ensemble members. Fair value is the share of members whose week ends YES. When the pool price is far from this number, traders have a reason to trade.
4. **Settlement = recomputable.** After the week ends (the next day, 06:00 UTC), the keeper fetches a fixed archive URL. It hashes the dates and values (not the raw response, which changes on every call), writes `raincheck v1 <market> <yes|no> value=<x> sha256=<hash>` in a memo, then resolves the market. Anyone can fetch the same URL, or the published snapshot, and check the hash and the outcome.

## Why the pm-AMM

Weather cover has three needs: a price at any moment, even when few people trade; a fixed payout the buyer knows before paying; and liquidity that stays safe to provide as the week runs out and the answer becomes obvious. The pm-AMM is the one design we found that meets all three:

| Option | What goes wrong for weather cover |
|---|---|
| Order book | A dry-week market for one town has a handful of traders. Most of the time there is no one on the other side, so there is no price and no cover to buy. |
| Parimutuel pool | The payout depends on how the pool ends up, so a farmer can't know what they are buying. Cover needs a known payout. |
| Constant-product AMM (x·y=k) | Always quotes, but its liquidity stays the same until the end. As the week runs out and the forecast firms up, anyone who knows the answer drains the pool at a stale price. |
| LMSR | Always quotes, but its depth is one number set at the start. It doesn't thin out as the answer becomes known, and the operator funds its worst-case loss upfront. |
| **pm-AMM** | Always quotes, pays exactly 1 tUSD per winning token, and its depth falls as √(time left) ([Paradigm, 2024](https://www.paradigm.xyz/2024/11/pm-amm)). Liquidity providers lose at an even rate through the week instead of being drained on the last day. |

What it makes possible here:

- **Opening at the climate odds.** Each pool is seeded at the 30-year historical probability (`initialPriceBps`, a custom seed from 1–99%). The price starts at "what usually happens" and traders move it toward the forecast ([lib/keeper.cjs](lib/keeper.cjs), [lib/odds.cjs](lib/odds.cjs)).
- **A fixed, quoted payout.** 10 tUSD of cover at a 31% price shows "≈ 30.52 tUSD if under 10 mm of rain" before you pay, and that is what you get ([lib/relay.cjs](lib/relay.cjs)).
- **A pool that runs itself.** The 2% fee on the tUSD leg pays half to the market creator, our keeper, which helps fund opening the next week's markets.
- **Short markets for the demo.** The same math runs a 6-minute market as well as a 7-day one, so [/demo](https://raincheck-chi.vercel.app/demo) shows the real pool, not a mock.

The honest gap: daily rain is spiky and the pm-AMM's pricing assumes a smoother, bell-shaped outcome. Heat-week markets fit that model best. See [Data](#data).

## Traction (read from the chain)

`npm run traction` reads every market the keeper opened and counts wallets, trades, volume, fees and payouts from devnet transactions. It needs no key, so anyone can run it. `--users` lists each wallet, and `--write` saves the snapshot to [`data/traction.json`](data/traction.json). Our own test wallets are listed in [`data/team-wallets.json`](data/team-wallets.json) and shown apart ([lib/traction.cjs](lib/traction.cjs), [scripts/traction.cjs](scripts/traction.cjs)).

Snapshot, Dec 7, 2026, 13:03 UTC:

| | Wallets | Trades | Volume | Fees | Claims | Paid out |
|---|---|---|---|---|---|---|
| All wallets | 7 | 14 | 140.00 tUSD | 2.80 tUSD | 7 | 132.80 tUSD |
| Outside the team | 1 | 1 | 10.00 tUSD | 0.20 tUSD | 0 | 0 |

13 of the 14 trades are ours, from building, testing and recording the demo video. The first outside tester bought cover on a weekly market on Dec 7. Run the command for the current numbers.

## What runs today

All of these work offline or against free public APIs. No keys and no wallet are needed.

```bash
npm test                                          # 28 tests, offline fixtures
npm run odds:build -- --weeks 2                   # data/odds.json from 30-year history
npm run fair -- --all                             # forecast odds for every market in odds.json
npm run settle:dry-run -- lilongwe-dry-2026-11-29 # settle a finished week, print the memo
npm run traction                                  # users, trades, volume, fees from devnet
```

### Keeper (devnet)

```bash
npm run devnet:setup                 # keeper key, tUSD mint, 100k tUSD float (needs ~0.5 devnet SOL)
npm run keeper -- open               # a pm-AMM market per town × type for each week not yet started
npm run keeper -- settle             # memo + resolveMarket in one transaction for each closed week
npm run keeper -- demo lilongwe-dry-2026-11-23   # 6-minute market on a finished week, for a live settle
npm run keeper -- status
```

Every command takes `--dry-run`. Demo markets last 6 minutes because the pm-AMM rejects markets of 300 s or less, checked against the chain clock, which runs a few seconds ahead ([lib/keeper.cjs](lib/keeper.cjs)). Markets are seeded at their historical odds (`initialPriceBps`) with 500 tUSD of liquidity. They close at local midnight after the week's last day and settle from 06:00 UTC the next morning ([lib/keeper.cjs](lib/keeper.cjs)). Settlement puts the memo and `resolveMarket` in the **same transaction** ([scripts/keeper.cjs](scripts/keeper.cjs)), so an outcome can't land onchain without its fingerprint. Opened markets are listed in `data/devnet.json`.

**On a schedule.** A GitHub Actions job runs the keeper every hour ([.github/workflows/keeper.yml](.github/workflows/keeper.yml)). It settles the weeks whose data is in, prices the next two weeks (`build-odds --keep` adds new weeks and leaves the odds of opened ones untouched), opens their markets, and commits the changed `data/*.json`. Each commit redeploys the site, so the Check page shows real settlements without anyone at a laptop. The key comes from the `KEEPER_SECRET` repository secret. Runs are listed in the repo's Actions tab.

tUSD ([lib/tusd.cjs](lib/tusd.cjs)) is our own devnet SPL token. The pm-AMM takes any SPL mint as collateral, so we don't depend on a shared faucet that runs dry. The keeper holds the mint authority and pays the fees.

### Live on devnet (Dec 6, 2026)

| What | Address |
|---|---|
| PREDICT pm-AMM program | [`GV1FMG…N16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| Keeper (fee payer, market authority) | [`7DCSDr…1EJ3`](https://explorer.solana.com/address/7DCSDrErcjPSj52y5VJAA5z5X14g6excCfUQL8e91EJ3?cluster=devnet) |
| tUSD mint | [`ApRiFw…wtsD`](https://explorer.solana.com/address/ApRiFwBqBaCMdyfJG1aoLy3jQ3nujFqiV32CE3LzwtsD?cluster=devnet) |
| 12 weekly markets (3 towns × dry/heat × weeks of Dec 7 and Dec 14) | listed with their open transactions in [`data/devnet.json`](data/devnet.json) |

| Step | Transaction |
|---|---|
| Open `lilongwe-dry-2026-12-07` at 2778 bps with 500 tUSD | [`3JA9j5…zj7Fc`](https://explorer.solana.com/tx/3JA9j5awzCiZEimU1qnG3NtnQpeVnw3nU9Z3TwLnZr7aFwkgUcNVNxFaRmtz9LhJj9VNDrYQqdQL61fPwrdzj7Fc?cluster=devnet) |
| Buy 10 tUSD of cover from the web app (test wallet, 0 SOL) | [`4TrTrE…8xFGPk`](https://explorer.solana.com/tx/4TrTrEgCTDRFiN4pG4Kg9FRg38196hAW9xuDp8v4mjfGkQTqgRKomCiW2TJ3crkiREgqPh3p5LHbBaDuAr8xFGPk?cluster=devnet) |
| Settle a demo market on Lilongwe Nov 23–29 (2.9 mm → YES): memo + `resolveMarket` in one transaction | [`2voMvE…STTU`](https://explorer.solana.com/tx/2voMvE5mzJveQY1wDEaEmxQbBo57ykiCEmEYFTxd9p47GhruaSKs4qFKeYLDDxhNeG7MhiqoSztV7UzZ3SC7STTU?cluster=devnet) |

**Full cycle on one 6-minute demo market** (Lilongwe Nov 23–29, a wallet with 0 SOL through the relay):

| Step | Transaction |
|---|---|
| Open the market | [`29KsVA…NYZ6`](https://explorer.solana.com/tx/29KsVAvTkKRmsRuQhK1k7UGasAMhRsSbYn9JKvfVtnpFocRGRFVoCKkM6GdHdeJhCApMfUsxqRCnaXhy4amXNYZ6?cluster=devnet) |
| Buy 10 tUSD of cover → 18.98 YES | [`4Rb1ZH…1E2p`](https://explorer.solana.com/tx/4Rb1ZHbqyjYecSbYVZNCrhE943jxa9QgFfdAtDre6wPMkzeBvjM7woKM3m2ks58LCfK1DLcHgAkEfCn4xDXz1E2p?cluster=devnet) |
| Settle: 2.9 mm → YES, memo + `resolveMarket` | [`2xVoxE…hsyp`](https://explorer.solana.com/tx/2xVoxESkiw9r7n8j8hyVvt7SSxSTPcaqDkZwjb6sNoqTuYwNTKJm8NXPiR7ArtY9gkGDYtavukAU82etC76mhsyp?cluster=devnet) |
| Claim → 18.98 tUSD paid out | [`2hVrUF…c1mp`](https://explorer.solana.com/tx/2hVrUFVvN4VxgkMr44pU4X8YmwWJRRit83GT575fbNCNRsrjFugJmpBz1dkCKAWgLdPmoVZKZ1F447aU8kqLc1mp?cluster=devnet) |

### Buying cover without SOL

Visitors connect Phantom, Solflare or Backpack on devnet, or press **Use a test wallet**, which makes a key in the browser. They never need SOL:

1. **Get 100 test dollars**: `/api/faucet` mints tUSD to the wallet, keeper pays ([lib/relay.cjs](lib/relay.cjs)).
2. **Buy**: `/api/buy` builds the swap (`usdcToYes`) with the keeper as fee payer, including rent for new token accounts, signs it as fee payer, and returns it with an exact quote. The quote first decays the stored reserves to now (liquidity falls as √(time left)), so it matches what lands onchain.
3. The wallet signs as the trader and `/api/submit` forwards it. The relay only forwards a transaction that still carries a valid keeper signature, so the keeper can only pay for messages it built. An unsigned or edited transaction is refused.
4. **Claim**: after settlement, `/api/claim` builds `claimWinnings` the same way, from the wallet panel.

### Watch it settle (`/demo`)

Real weeks settle the Monday after they end, so the demo page replays one in six minutes ([app/demo/DemoClient.jsx](app/demo/DemoClient.jsx), [lib/demo.cjs](lib/demo.cjs)):

1. Anyone can open a 6-minute market on Lilongwe Nov 23–29, a week that already happened. It starts at the 30-year odds (51%) with 500 tUSD in the pool. One demo market runs at a time and every visitor shares it, which caps the keeper's SOL spend.
2. Visitors buy cover through the same relay as the real markets.
3. When the clock runs out, the page asks `/api/demo/settle`. Anyone may trigger it, because the outcome comes from Open-Meteo, not from the caller. The keeper writes the memo and `resolveMarket` in one transaction.
4. The page shows the proof with **Recompute** (your browser refetches and rehashes the week), then **Claim**.

The app reads markets straight from the chain (every market whose authority is the keeper), so it needs no state file and also sees markets opened from another machine ([lib/relay.cjs](lib/relay.cjs)).

### Web app

```bash
npm install
npm run dev        # http://localhost:3000
```

- **Markets** ([app/page.jsx](app/page.jsx)): every open week, a card per town with history, the live forecast (fetched server-side, cached 30 min), the live pool price, and a Buy cover flow ([app/components/MarketCard.jsx](app/components/MarketCard.jsx)).
- **Wallet** ([app/components/Wallet.jsx](app/components/Wallet.jsx)): connect sheet, balance, top-up, your cover, and Claim.
- **Check a result** ([app/check/page.jsx](app/check/page.jsx)): settled weeks with their daily numbers. **Recompute in my browser** ([app/check/Recompute.jsx](app/check/Recompute.jsx)) checks the published snapshot against the fingerprint, then fetches the same Open-Meteo address from the visitor's browser and hashes it again.

**Hosted** at [raincheck-chi.vercel.app](https://raincheck-chi.vercel.app) on Vercel, which deploys each push to `main`. The server reads the keeper key from the `KEEPER_SECRET` environment variable (the key file's JSON array), never from the repo ([lib/chain.cjs](lib/chain.cjs)). `uuid` is pinned to v11 under `rpc-websockets` in `package.json`, because v14 can't be `require()`d on Vercel's runtime.

The history cache (`data/history/`, ~750 KB) is gitignored. Rebuild it with `npm run odds:fetch-history`.

Example dry run on a real week (fetched Dec 6, 2026):

```
market     lilongwe-dry-2026-11-29  (2026-11-29 → 2026-12-05)
daily      0.6, 9.4, 2, 8, 0, 2.8, 8.7 mm
sum        31.5 mm  vs line < 10 mm
outcome    NO
sha256     931c8b160581af16fb2ceea7c34771aa61d21fe61499b08ef18757ae5ff8e1b7
recompute  hash matches, outcome matches
```

Two fetches a few seconds apart gave the same sha256.

## Code map

| File | What it does |
|---|---|
| [lib/towns.cjs](lib/towns.cjs) | Towns (Lilongwe, Harare, Lusaka) and the two market types (`dry` < 10 mm sum, `heat` > line mean) |
| [lib/odds.cjs](lib/odds.cjs) | Historical windows, percentile lines, ensemble probability, bps clamp to 100..9900 |
| [lib/settle.cjs](lib/settle.cjs) | Pinned source URL, canonical snapshot + sha256, outcome, memo text, `verifySnapshot` for Recompute |
| [lib/openmeteo.cjs](lib/openmeteo.cjs) | Open-Meteo archive and ensemble URLs, fetch with retry |
| [lib/weeks.cjs](lib/weeks.cjs) | Week dates, settle time, market ids |
| [lib/forecast.cjs](lib/forecast.cjs) | Forecast odds: measured days + 31 ensemble runs |
| [lib/markets.cjs](lib/markets.cjs) | Open markets for the app, grouped by week, with cached forecasts |
| [lib/keeper.cjs](lib/keeper.cjs) | Which markets to open and settle, and when |
| [lib/relay.cjs](lib/relay.cjs) | Fee-payer relay: keeper markets from chain, quotes, buy and claim transactions, submit checks, faucet, account view |
| [lib/demo.cjs](lib/demo.cjs) | Shared 6-minute demo market: open, status, settle with proof |
| [lib/traction.cjs](lib/traction.cjs) | Classifies market transactions into trades and claims, totals users, volume, fees |
| [app/api/](app/api) | `faucet`, `buy`, `claim`, `submit`, `account`, `prices`, `demo`, `demo/settle` routes |
| [scripts/keeper.cjs](scripts/keeper.cjs) | `open`, `demo`, `settle`, `status` |
| [scripts/build-odds.cjs](scripts/build-odds.cjs) | Writes `data/odds.json` |
| [scripts/fair-value.cjs](scripts/fair-value.cjs) | Forecast odds per market |
| [scripts/settle-dry-run.cjs](scripts/settle-dry-run.cjs) | Off-chain settlement, `--save` adds the record to `data/settlements.json` |
| [scripts/traction.cjs](scripts/traction.cjs) | Reads devnet and prints traction; `--users`, `--write` |

`lib/settle.cjs` uses Web Crypto (`crypto.subtle`), so the same file can run the Recompute check in a browser.

## Data

- **Source:** [Open-Meteo](https://open-meteo.com), free and keyless. The archive API (ERA5-based reanalysis) is used for history and settlement. The ensemble API (`gfs_seamless`, 31 members) is used for forecasts.
- **Area, not a station:** values are for the model grid cell around each town (~25 km), so one broken rain gauge can't decide a market.
- **Why heat markets too:** daily rain is spiky (skew 2.5–3.6), while weekly-average highs are close to a bell curve. The pm-AMM's pricing assumes the second kind of shape. Dry-week cover is the product people need; heat-week markets are the ones the AMM's model fits best. Both are offered, and this is stated openly.

## Honest limits

- Recent archive days are model analysis, and Open-Meteo can revise them later. A fresh fetch weeks afterwards may not match the settlement hash. That is why the snapshot is published: the hash proves what the keeper saw at settle time.
- Historical windows overlap (15 start days × 30 years = 450 windows, but only ~30 independent years), so treat opening odds as ±a few points.
- The forecast is the raw ensemble with no bias correction against the archive grid. On Dec 6 it gave Harare heat-week odds of 77% against a 10% history. That may be a real hot spell or a model bias. Bias correction is not built yet.
- The keeper is a single trusted signer that posts the outcome. The memo and the snapshot make a wrong outcome easy to catch, but nothing onchain prevents it.
- Pools are seeded with 500 tUSD, so a 10 tUSD buy moves the price by about 2 points. Deeper seeding is a keeper flag (`--seed`).
- The relay pays rent for new token accounts, so a determined visitor could make the keeper spend devnet SOL. The faucet is capped (no drip above 50 tUSD, one per 10 minutes per wallet), and that's acceptable for devnet only.

## Not built yet

- Sell cover before the week ends, and provide liquidity, from the web app.
- Settlements for real (non-demo) weeks: the scheduled keeper settles the first on Mon Dec 14 from 06:00 UTC. The Check page shows the demo settlement onchain; the other records are dry runs.

## License

MIT

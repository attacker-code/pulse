# Pulse — hackathon submission

**Live:** https://pulse-markets.fly.dev · **Repo:** https://github.com/attacker-code/pulse

Built with the pm-AMM by PREDICT, hosted on Fly.io, RPC by Helius.

## One line

**Pulse turns prediction markets into a 15-minute product: a new SOL market every quarter hour, priced by the pm-AMM and settled from a 1-minute candle close.**

## The problem

Prediction markets are event-driven and slow. Perp traders live in 5–60 minute horizons, but there is no liquid, always-on way to trade a short-dated binary outcome. Order books cannot bootstrap a $10–$100 market that expires in 15 minutes, and a constant-product AMM loses so much to arbitrage near expiry that no LP will fund one.

## The product

Every :00, :15, :30 and :45 UTC, Pulse opens a market:

> **SOL > $73 at 20:30 UTC?**

Users buy YES or NO with test USDC. The round closes on the quarter hour; the winning side is the close of the 1-minute SOL-USD candle that ends at expiry. Winners redeem 1 USDC per winning token. The next round opens immediately.

The app shows the live probability, a chart sampled from chain state, the pool, countdown, positions, claims, and a leaderboard built from indexed on-chain volume.

## Why the pm-AMM is core

A 15-minute market is the worst case for a generic AMM:

- Outcome tokens converge to $1/$0, so volatility collapses toward expiry.
- On a constant-product curve, LP losses to arbitrage grow without bound as `T−t → 0`.
- The pm-AMM's dynamic liquidity `L(t) = L₀·√(T−t)` keeps expected LVR a constant fraction of pool value, in price **and** time.

Without that property, a 15-minute market has no LP and therefore no market. Pulse is only viable because of it.

## Depth of integration

Pulse uses the deployed pm-AMM program for the full lifecycle:

`initialize_market` · `deposit_liquidity` · `swap` (all six directions) · `accrue` · `resolve_market` · `claim_winnings` · `claim_lp_residuals`

Plus:
- **Exact quotes by simulation.** Before signing, the app builds the real swap instruction and simulates it against current bank state, then applies 1% slippage. No closed-form guessing.
- **A round engine** that opens, accrues, settles and recycles LP capital on a schedule.
- **An on-chain indexer** that derives trader volume from SPL token deltas (no instruction decoding, no database).
- **A faucet** so judges can try it in one click.

## Settlement, in the open

Every round stores the exact candle used: open time, OHLCV, the price, the source, and the resolve transaction. Anyone can re-fetch the candle and check the outcome. The rule is `close(end_ts) > strike → YES`, ties → NO. No admin discretion in the outcome; the keeper only relays a public number.

## Why Solana

- A new market every 15 minutes means ~96 market creations, thousands of swaps and claims per day. At fractions of a cent per transaction, that is a product; elsewhere it is a fee problem.
- Sub-second confirmation makes a 15-minute round feel like a trading app, not a settlement queue.
- The pm-AMM is already deployed and open-source on Solana.

## What was built during the hackathon

The entire Pulse product: round engine, settlement pipeline, indexer, API, web app, faucet, round ledger and UI. The pm-AMM program and SDK are pre-existing MIT dependencies.

## What is next

- On-chain resolution: Pyth/Switchboard feed + a PDA market authority, so resolution is permissionless rather than keeper-relayed.
- Commitment vaults per round: users crowdfund the liquidity and set the opening odds before trading starts.
- Multi-outcome rounds (above / inside / below a band) using pm-AMM group markets.
- Creator fee sharing and a public LP vault that allocates across rounds with `suggest_l_zero`.

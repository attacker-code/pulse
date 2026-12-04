# Security model — Pulse

Scope: the Pulse application (round engine, API, web app, faucet) on **devnet**.
The pm-AMM program (`GV1FMG…N16y`) is an external, pre-existing dependency and is
out of scope here.

This document is a threat model, not an audit. It exists so reviewers can attack
the right surfaces and so the limitations are explicit.

## Assets

1. **Worker / treasury wallet** — pays round rent and fees, seeds liquidity, funds the faucet.
2. **LP capital** — 50 mUSDC seeded per round; recovered with `claim_lp_residuals` + `claim_winnings`.
3. **User test funds** — 25 mUSDC + 0.05 SOL per wallet from the faucet.
4. **Resolution integrity** — the winning side of each market.
5. **Availability** — a round must open every 15 minutes and settle after expiry.

## Threat model

### 1. Resolver authority (highest impact)

Today the market authority is the worker hot wallet. A compromised key can call
`resolve_market` with an arbitrary side.

**Mitigations today**
- The outcome is derived mechanically from a public 1-minute candle, and the raw
  candle (open time, OHLCV), the price, the source and the resolve transaction are
  stored and shown for every round.
- The keeper refuses to resolve before the candle is closed.
- The wallet holds only devnet funds.

**Known gap**
- Not permissionless. Production requires an on-chain resolver (Pyth/Switchboard
  feed + PDA authority) and a multisig upgrade authority.

### 2. Settlement source manipulation

Settlement uses the close of the 1-minute SOL-USD candle that ends exactly at
`end_ts` (Coinbase primary, Binance fallback).

**Mitigations**
- The candle is fetched only after it is closed; the exact candle is persisted.
- The rule is fixed and public: `close > strike → YES`, ties → NO.
- Anyone can re-fetch the same candle and the resolve tx.

**Known gap**
- Two centralized exchanges are trusted for the number. A production system
  should use an on-chain oracle with a dispute window.

### 3. Market-id collisions

`marketId` is global per pm-AMM program; other teams use the same deployment.

**Mitigations**
- Pulse namespaces every id: `marketId = 7_919_000_000_000 + roundId`.
- Before creating, the engine reads the PDA and refuses to adopt a market whose
  name/end time is not ours.

### 4. Faucet abuse

The faucet sends 25 mUSDC (+ 0.05 SOL once) per wallet.

**Mitigations**
- 1 claim per wallet per hour.
- 10-second per-IP throttle (client IP via `cf-connecting-ip` / `x-forwarded-for`).
- Global cap (4,000 mUSDC) and a worker balance floor.

**Known gap**
- A determined attacker with many wallets can still drain the devnet treasury.
  Acceptable for a hackathon; production needs proof-of-personhood or an allowlist.

### 5. Keeper key exposure

**Mitigations**
- The key lives in a Fly secret / gitignored file, never in the repo or the browser.
- The RPC provider key is server-side only; the browser talks to `/api/rpc`, which
  forwards JSON-RPC and never returns the upstream URL.
- `/api/health` and `/api/config` redact the provider key.

**Known gap**
- Single hot key, no HSM, no multisig.

### 6. Transaction-level attacks

**Mitigations**
- Buys are market orders with a 90-second expiry guard and a 40% price-impact cap.
- `sendInstructions` requests 1.4M CU and confirms with the blockheight strategy
  (HTTP polling), so a flaky WebSocket cannot hang the flow.
- The UI simulates the swap before signing and shows the estimate.

**Known gap**
- Market orders accept the AMM price; there is no per-user slippage setting yet.

### 7. Round lifecycle races

**Mitigations**
- `minOut` is 0 and the round is close-guarded; resolution waits for the candle.
- The engine is non-reentrant, has a 90-second watchdog and 20-second RPC timeouts.
- Re-creation is idempotent: a deterministic id plus an "already on-chain" recovery path.

### 8. Indexer trust

**Mitigations**
- Only transactions whose signer owns the collateral account are counted.
- Only instructions whose Anchor discriminator is `swap` count as volume.
- The worker is excluded from the public leaderboard.

**Known gap**
- Volume is derived from token balance deltas, not from decoded swap arguments.

### 9. API surface

- CORS is open (public read API); writes are limited to `/api/faucet` and the
  admin endpoints, which require `ADMIN_SECRET`.
- JSON body limit: 256 KB. Per-IP RPC proxy limit: 80 requests / 10 s.
- `/api/rpc` forwards only to the configured upstream; it is not an open proxy.

### 10. Data store

- A single JSON file on a Fly volume, written atomically (tmp + rename).
- No secrets, no private keys, no user PII. Wallet addresses are public chain data.

## Out of scope

- The pm-AMM program itself and its math.
- Solana runtime / validator behavior.
- Mainnet deployment (this build is devnet only).

## Reporting a vulnerability

Please **do not open a public issue** for a security report.

- Telegram: `@jeanpierrepolnaref`
- Include: affected endpoint or instruction, reproduction steps, and impact.

We will acknowledge within 48 hours, fix on devnet, and credit reporters in the
README if they want.

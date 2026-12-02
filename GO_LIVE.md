# Go live

Pulse is deployed at **https://pulse-markets.fly.dev** (Fly.io, region `iad`) with Helius devnet RPC.

## Current setup

| Piece | Value |
|---|---|
| App | `pulse-markets` (Fly, 1 machine, 512MB, `iad`) |
| Volume | `pulse_data` → `/app/data` (round ledger survives deploys) |
| RPC (server) | Helius devnet (`RPC_URL` secret) |
| RPC (browser) | `/api/rpc` proxy → key never ships to the client |
| Worker wallet | `BZ84abazb7czwgtYScxMkGKTvHsxszjvD8d6Ar1NWTDT` |
| Seed per round | 25 mUSDC |
| Faucet | 25 mUSDC / wallet / hour, per-IP cooldown, 4,000 cap |

## Redeploy

```bash
fly deploy -a pulse-markets --ha=false
```

## Secrets

```bash
fly secrets list -a pulse-markets
fly secrets set -a pulse-markets RPC_URL='https://devnet.helius-rpc.com/?api-key=...'
```

`WORKER_KEYPAIR` is the JSON array from `devnet-wallet.json` (never committed).

## Operations

```bash
fly logs -a pulse-markets                 # engine + indexer logs
fly status -a pulse-markets               # machine health
curl -s https://pulse-markets.fly.dev/api/health | jq
```

The engine has a 90s watchdog, 20s RPC timeouts and blockheight-based confirmation, so a hung RPC cannot freeze round creation.

## Round ledger

The JSON store lives on the Fly volume. To inspect or seed:

```bash
fly ssh console -a pulse-markets -C "cat /app/data/pulse.json" | head -c 500
```

## SOL budget

Each round creates 7 accounts. Measured cost: **0.0278 SOL** — 85% is the two Metaplex metadata accounts that `initialize_market` creates for the YES/NO mints.

| Cadence | Rounds/day | SOL/day |
|---|---|---|
| 15 min | 96 | **2.67** |
| 30 min | 48 | 1.33 |
| 60 min | 24 | 0.67 |

The engine pauses cleanly below `MIN_SOL_TO_CREATE=0.25` and `/api/health` reports `runwayHours`.

To fund devnet SOL:

```bash
# worker address
BZ84abazb7czwgtYScxMkGKTvHsxszjvD8d6Ar1NWTDT
```

- <https://faucet.solana.com> — paste the address, 1 SOL per request.
- Helius dashboard faucet (Developer plan).
- Hackathon Discord — teams share devnet SOL freely.

Check the runway any time:

```bash
curl -s https://pulse-markets.fly.dev/api/health | jq '{workerBalance, runwayHours, solLow}'
```

## Traction checklist (the bounty weighs this most)

- [ ] Post the live link in the hackathon Discord/Telegram and the pm-AMM Telegram (`t.me/sparkdotfun/4496`).
- [ ] Let it run 48h so the history grid and leaderboard are populated.
- [ ] Get 10+ distinct wallets to trade (5 traders in one round beats 100 empty rounds).
- [ ] Record the demo **after** a round settles on camera.
- [ ] Submit early to Helius with the same email (they upgrade the plan) and to the hackathon.

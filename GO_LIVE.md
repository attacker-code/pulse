# Go live — 20 minutes

Everything is built and tested end-to-end on a devnet fork. The only thing standing between this repo and a public demo is **devnet SOL**.

## 0. The blocker (1 minute)

Devnet’s RPC faucet is closed (`410 Gone`). Send **1 devnet SOL** to the worker/treasury wallet:

```
BZ84abazb7czwgtYScxMkGKTvHsxszjvD8d6Ar1NWTDT
```

Get it at <https://faucet.solana.com> (paste the address, choose Devnet). One SOL is enough for ~4,000 transactions plus account rent.

## 1. Point the app at devnet (2 minutes)

```bash
cd pulse
cp .env.example .env
# edit .env:
#   RPC_URL=https://api.devnet.solana.com
#   WORKER_KEYPAIR=./devnet-wallet.json
#   VITE_RPC_URL=https://api.devnet.solana.com

npm run dev          # API :8787 + web :5173
```

The engine opens the next quarter-hour round automatically. If you start it mid-round with less than 5 minutes left, wait for the next boundary.

## 2. Verify (2 minutes)

```bash
curl -s localhost:8787/api/health | jq
curl -s localhost:8787/api/rounds | jq '.rounds[0] | {roundId,status,title,priceYes,poolUsdc}'
```

- `workerBalance` > 0.5
- a round with `status: "open"`
- after the quarter hour: `status: "resolved"` and a `resolution` object with the candle and the tx

## 3. Push to GitHub (3 minutes)

```bash
git remote add origin git@github.com:<you>/pulse.git
git push -u origin main
```

The repo is already initialised and committed. `devnet-wallet.json`, `.env` and `data/` are gitignored — **never commit them**.

## 4. Deploy (10 minutes)

The app is one Node process: SPA + API + engine. Use the included `Dockerfile`.

### Railway (easiest)

1. New project → Deploy from GitHub repo.
2. Add variables:
   - `RPC_URL` — your devnet RPC (OrbitFlare / Helius / Triton)
   - `VITE_RPC_URL` — the same public URL
   - `PULSE_CLUSTER=devnet`
   - `WORKER_KEYPAIR` — the **JSON array** from `devnet-wallet.json`
   - `SEED_USDC=10`
   - `AUTO_TOP_UP=true`
3. Deploy. Railway injects `PORT`; the server reads it.
4. Open the URL, connect Phantom on devnet, tap **+** for test mUSDC.

### Fly.io

```bash
fly launch --dockerfile Dockerfile
fly secrets set RPC_URL=... VITE_RPC_URL=... WORKER_KEYPAIR='[...]' PULSE_CLUSTER=devnet
fly deploy
```

### Important

- Build once with `VITE_RPC_URL` set; Vite inlines it into the browser bundle.
- If you host the API on a private RPC, the browser still needs a reachable one for signing.
- Keep **one** worker running. Two workers will race to create the same round.

## 5. Make it survive the week (2 minutes)

- The engine tops up its treasury hourly from the pm-AMM hackathon faucet (`AUTO_TOP_UP`). It gives 1,000 mUSDC per wallet per hour.
- Watch `/api/health` for `workerBalance` and `engine.lastError`.
- If the worker runs out of SOL the engine skips rounds and logs `has X SOL — skipping creation`.

## 6. Submit (5 minutes)

- <https://hackathons.solana.com/hackathons/perps-and-prediction-markets>
- Include: GitHub link, live URL, 90-second video (`DEMO.md`), and the description in `SUBMISSION.md`.
- State clearly what was built during the hackathon (everything in this repo except the pm-AMM dependency).

## Traction checklist (the bounty weighs this most)

- [ ] Post the live link in the hackathon Discord/Telegram and the pm-AMM Telegram (`t.me/sparkdotfun/4496`).
- [ ] Run rounds for 48h before judging so the history grid and leaderboard are populated.
- [ ] Get 10+ distinct wallets to trade (a single round with 5 traders is a better screenshot than 100 empty rounds).
- [ ] Screenshot the leaderboard with real volume.
- [ ] Record the demo **after** at least one round has settled on camera.

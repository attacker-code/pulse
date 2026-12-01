# Pulse — 90 second demo script

**Before recording:** open the app on a wide window, wallet connected on devnet, and start recording **3–4 minutes before a quarter hour** so the round settles on camera.

---

### 0:00–0:12 — The hook

> “Prediction markets only close when the news happens. Perp traders live in fifteen-minute horizons. Pulse closes the gap: a new SOL market every quarter hour.”

Screen: homepage, live round counting down.

### 0:12–0:30 — The product

> “Every :00, :15, :30 and :45 UTC, Pulse asks one question: will SOL be above this strike when the round closes? You buy YES or NO with test USDC.”

Screen: point at the strike, the countdown, the YES/NO prices. Click `Buy YES · $1`. Show the simulation quote (not a guess) → confirm → position appears.

### 0:30–0:50 — Why it needs the pm-AMM

> “A 15-minute market is the worst case for a normal AMM. Outcome tokens pin to zero or one, so volatility collapses into expiry and LPs get farmed. The pm-AMM’s liquidity decays as the square root of time left, so expected losses stay uniform at 5% or 95%, with 14 minutes or 14 seconds left. That is what makes an LP possible here at all.”

Screen: scroll to the “Why short-dated markets need it” panel; highlight `L(t) = L₀·√(T−t)`.

### 0:50–1:10 — Settlement you can check

> “At expiry the keeper fetches the one-minute candle that ends exactly at the close, reads the close, and resolves on-chain. The candle, the timestamp, the price and the transaction are attached to every round. Anyone can re-fetch the candle and verify it. No committee.”

Screen: open the settled round, show `SETTLEMENT $73.53 · candle 20:29–20:30 UTC · Coinbase`, click `verify candle ↗`, then `resolve tx ↗` on Solscan.

### 1:10–1:25 — The loop

> “Claim, and the next round is already open. Positions, a leaderboard indexed from chain, and a faucet so anyone can try it in ten seconds.”

Screen: claim the position, show the balance, scroll to Recent rounds + Leaderboard.

### 1:25–1:30 — Close

> “Ninety-six markets a day, each one a pm-AMM. That is Pulse.”

---

## B-roll checklist

- [ ] Live round with a non-50% price (someone traded)
- [ ] Simulation quote changing with size
- [ ] Settled round with the settlement bar
- [ ] Solscan resolve transaction
- [ ] Leaderboard with 2+ wallets
- [ ] Mobile view (390px)

## Honest limitations to mention if asked

- Settlement is relayed by a keeper; the inputs are public and stored, but the market authority is a hot wallet (production: Pyth/Switchboard + PDA authority).
- Devnet only; mUSDC has no value.
- LP capital is finite and LVR is real; the demo treasury is topped up hourly from the hackathon faucet.

import { PublicKey } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { env } from "./env";
import { readMarket, sendAndConfirm, signingClient } from "./solana";
import { allRounds } from "./store";
import { getSpot } from "./settle";
import { loadWorkerKeypair } from "./env";
import type { RoundRecord } from "../shared/types";

/** Standard normal CDF (Abramowitz & Stegun 7.1.26). */
function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

const SECONDS_PER_YEAR = 365 * 24 * 3600;

/**
 * Fair probability that spot at expiry is above the strike, under a zero-drift
 * lognormal with annualised vol `sigma`. For 15-minute horizons this is the
 * standard short-dated binary approximation.
 */
export function fairProbability(
  spot: number,
  strike: number,
  secondsLeft: number,
  sigma = env.pricerSigma,
): number {
  if (!Number.isFinite(spot) || spot <= 0 || strike <= 0) return 0.5;
  const t = Math.max(secondsLeft, 1) / SECONDS_PER_YEAR;
  const denom = spot * sigma * Math.sqrt(t);
  if (denom <= 0) return spot > strike ? 0.99 : 0.01;
  const z = (spot - strike) / denom;
  return Math.min(0.99, Math.max(0.01, normCdf(z)));
}

const state = new Map<string, { trades: number; lastAt: number }>();

/**
 * Reference pricer. A 15-minute AMM only shows a meaningful probability if
 * somebody arbitrages it against spot. This keeper does that with tiny clips
 * when the book is more than `edge` away from the model, so the market the
 * user sees is anchored to the underlying instead of to the last trade.
 *
 * It trades from the worker wallet and is deliberately excluded from the
 * public leaderboard: it is infrastructure, not a user.
 */
export async function priceRound(rec: RoundRecord): Promise<void> {
  if (!env.pricerEnabled || rec.resolution || rec.failed) return;
  const now = Math.floor(Date.now() / 1000);
  const left = rec.endTs - now;
  if (left < 75 || left > 900) return;

  const s = state.get(rec.marketPda) || { trades: 0, lastAt: 0 };
  if (s.trades >= env.pricerMaxTradesPerRound) return;
  if (now - s.lastAt < 35) return;

  const live = await readMarket(rec.marketPda, 1500);
  if (!live || live.resolved) return;

  let spot: number;
  try {
    spot = await getSpot();
  } catch {
    return;
  }

  const fair = fairProbability(spot, rec.strikeUsd, left);
  const edge = fair - live.priceYes;
  if (Math.abs(edge) < env.pricerEdge) return;

  const side = edge > 0 ? "yes" : "no";
  const amount = Math.min(env.pricerClipUsdc, Math.max(0.2, Math.abs(edge) * 2));

  try {
    const kp = loadWorkerKeypair();
    const client = signingClient(kp);
    const yes = client.yesMint(new PublicKey(rec.marketPda));
    const no = client.noMint(new PublicKey(rec.marketPda));
    const ix = await client.ix.swap({
      signer: kp.publicKey,
      market: new PublicKey(rec.marketPda),
      direction: side === "yes" ? "usdcToYes" : "usdcToNo",
      amountIn: Math.round(amount * 1e6),
      minOutput: 0,
    });
    // the program expects both outcome accounts to exist
    const atas = [yes, no].map((mint) =>
      createAssociatedTokenAccountIdempotentInstruction(
        kp.publicKey,
        getAssociatedTokenAddressSync(mint, kp.publicKey),
        kp.publicKey,
        mint,
      ),
    );
    const sig = await sendAndConfirm(kp, [...atas, ix]);
    s.trades += 1;
    s.lastAt = now;
    state.set(rec.marketPda, s);
    console.log(
      `[pricer] ${rec.roundId} fair ${(fair * 100).toFixed(0)}% vs ${(live.priceYes * 100).toFixed(0)}% → bought ${side.toUpperCase()} $${amount.toFixed(2)} · ${sig.slice(0, 8)}…`,
    );
  } catch (e) {
    // insufficient balance / resolved race — try again next tick
    s.lastAt = now;
    state.set(rec.marketPda, s);
    console.warn(`[pricer] ${rec.roundId} swap failed: ${(e as Error).message.slice(0, 160)}`);
  }
}

export async function priceAllOpen(): Promise<void> {
  if (!env.pricerEnabled) return;
  for (const r of allRounds().slice(0, 4)) {
    await priceRound(r);
  }
}

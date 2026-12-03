import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { env, loadWorkerKeypair } from "./env";
import { connection, readMarket, sendAndConfirm, signingClient } from "./solana";
import { allRounds, getRound, putRound } from "./store";
import { getSettlementCandle, getSpot } from "./settle";
import { fairProbability, priceAllOpen } from "./pricer";
import {
  MARKET_ID_NAMESPACE,
  MIN_MARKET_SECONDS,
  PM_AMM_PROGRAM_ID,
  ROUND_SECONDS,
} from "../shared/config";
import { marketName, roundEnd, roundIdAt, roundStart, strikeFromSpot } from "../shared/rounds";
import type { RoundRecord, Side } from "../shared/types";

let worker: Keypair | null = null;
let client: ReturnType<typeof signingClient> | null = null;

export const engineState = {
  startedAt: Date.now(),
  lastTickAt: 0,
  lastTickMs: 0,
  lastError: null as string | null,
  creating: new Set<number>(),
  resolving: new Set<number>(),
  accrueAt: new Map<string, number>(),
  recycleAt: new Map<string, number>(),
  skipped: new Map<number, string>(),
};

function getClient() {
  if (client) return client;
  worker = loadWorkerKeypair();
  client = signingClient(worker);
  return client;
}

function getWorker(): Keypair {
  if (!worker) getClient();
  return worker!;
}

export function workerPubkey(): string | null {
  try {
    return (worker || loadWorkerKeypair()).publicKey.toBase58();
  } catch {
    return null;
  }
}

async function ensureSol(min = env.minSolToCreate): Promise<number> {
  const pk = getClient().walletPubkey();
  const bal = await connection.getBalance(pk);
  const sol = bal / LAMPORTS_PER_SOL;
  if (sol < min) {
    console.warn(`[engine] worker ${pk.toBase58()} has ${sol.toFixed(4)} SOL (< ${min}) — pausing new rounds`);
    return -1;
  }
  return sol;
}

async function collateralBalance(): Promise<number> {
  try {
    const pk = getClient().walletPubkey();
    const ata = getAssociatedTokenAddressSync(new PublicKey(env.collateralMint), pk);
    const b = await connection.getTokenAccountBalance(ata);
    return Number(b.value.uiAmountString || 0);
  } catch {
    return 0;
  }
}

let lastTopUp = 0;
/**
 * Devnet treasury top-up. The pm-AMM hackathon faucet gives 1,000 mUSDC per
 * wallet per hour; the round engine spends ~$10 per round, so an hourly pull
 * keeps the demo alive without manual intervention.
 */
async function maybeTopUp(): Promise<void> {
  if (!env.autoTopUp) return;
  const now = Math.floor(Date.now() / 1000);
  if (now - lastTopUp < 1800) return;
  const bal = await collateralBalance();
  if (bal >= env.seedUsdc * 10) return;
  lastTopUp = now;
  try {
    const pk = getClient().walletPubkey().toBase58();
    const res = await fetch(env.topUpUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: pk }),
    });
    const body = (await res.json().catch(() => ({}))) as any;
    if (res.ok) console.log(`[engine] treasury topped up from ${env.topUpUrl}`);
    else console.warn(`[engine] top-up refused: ${body?.error || res.status}`);
  } catch (e) {
    console.warn("[engine] top-up failed:", (e as Error).message);
  }
}

export async function ensureRound(roundId: number): Promise<RoundRecord | null> {
  const existing = getRound(roundId);
  if (existing) return existing;
  if (engineState.creating.has(roundId)) return null;

  const now = Math.floor(Date.now() / 1000);
  const start = roundStart(roundId);
  const end = roundEnd(roundId);

  if (now < start) return null;
  if (end - now < MIN_MARKET_SECONDS) {
    engineState.skipped.set(roundId, "too late to open a market");
    return null;
  }
  const solBal = await ensureSol();
  if (solBal < 0) return null;
  // Budget guard: below 1.5 SOL, halve the cadence to 30 minutes.
  if (solBal < 1.5 && roundId % 2 !== 0) {
    engineState.skipped.set(roundId, `30m cadence (low SOL ${solBal.toFixed(2)})`);
    return null;
  }
  await maybeTopUp();
  const usdc = await collateralBalance();
  if (usdc < env.seedUsdc) {
    engineState.skipped.set(roundId, `treasury has ${usdc.toFixed(2)} mUSDC`);
    console.warn(`[engine] treasury low (${usdc.toFixed(2)} mUSDC) — waiting for top-up`);
    return null;
  }

  engineState.creating.add(roundId);
  const c = getClient();
  const marketId = MARKET_ID_NAMESPACE + roundId;
  const market = c.marketPda(marketId);
  try {
    // Namespaced ids can still collide with a foreign market in theory; never
    // adopt an account we didn't create.
    const existing = await readMarket(market.toBase58(), 0);
    if (existing) {
      const ours = existing.name.startsWith("SOL > $") && Math.abs(existing.endTs - end) <= 2;
      if (!ours) {
        console.warn(
          `[engine] market id collision at ${market.toBase58()} (${existing.name}) — skipping round ${roundId}`,
        );
        engineState.skipped.set(roundId, "market id collision");
        return null;
      }
      const rec: RoundRecord = {
        roundId,
        marketId,
        marketPda: market.toBase58(),
        yesMint: c.yesMint(market).toBase58(),
        noMint: c.noMint(market).toBase58(),
        strikeUsd: existing.strikeUsd ?? 0,
        startTs: start,
        endTs: existing.endTs,
        createdAt: now,
        createSig: "already-on-chain",
        seedUsdc: env.seedUsdc,
        authority: (await getClient().walletPubkey()).toBase58(),
      };
      putRound(rec);
      return rec;
    }

    const spot = await getSpot();
    const strike = strikeFromSpot(spot);
    const name = marketName(strike, end);
    const fair = fairProbability(spot, strike, end - now);
    const initialPriceBps = Math.min(9900, Math.max(100, Math.round(fair * 10000)));
    const authority = getWorker().publicKey;

    const ixs = [
      await c.ix.initializeMarket({
        authority,
        marketId,
        endTs: end,
        name,
        initialPriceBps,
      }),
      await c.ix.depositLiquidity({
        signer: authority,
        market,
        amount: Math.round(env.seedUsdc * 1e6),
      }),
    ];
    const sig = await sendAndConfirm(getWorker(), ixs);

    const rec: RoundRecord = {
      roundId,
      marketId,
      marketPda: market.toBase58(),
      yesMint: c.yesMint(market).toBase58(),
      noMint: c.noMint(market).toBase58(),
      strikeUsd: strike,
      startTs: start,
      endTs: end,
      createdAt: now,
      createSig: sig,
      seedUsdc: env.seedUsdc,
      authority: authority.toBase58(),
    };
    putRound(rec);
    console.log(
      `[engine] opened round ${roundId} · SOL > $${strike} · fair ${(fair * 100).toFixed(0)}% · market ${rec.marketPda} · tx ${sig}`,
    );
    return rec;
  } catch (e) {
    const msg = (e as Error).message || String(e);
    engineState.lastError = msg;
    console.error(`[engine] create round ${roundId} failed:`, msg.slice(0, 400));

    // Recovery: the transaction may have landed even if confirmation timed out.
    try {
      const live = await readMarket(market.toBase58(), 0);
      if (live) {
        const rec: RoundRecord = {
          roundId,
          marketId,
          marketPda: market.toBase58(),
          yesMint: c.yesMint(market).toBase58(),
          noMint: c.noMint(market).toBase58(),
          strikeUsd: live.strikeUsd ?? 0,
          startTs: roundStart(roundId),
          endTs: live.endTs,
          createdAt: now,
          createSig: "recovered",
          seedUsdc: env.seedUsdc,
          authority: getWorker().publicKey.toBase58(),
        };
        putRound(rec);
        console.log(`[engine] recovered round ${roundId} from chain`);
        return rec;
      }
    } catch {
      /* ignore */
    }
    return null;
  } finally {
    engineState.creating.delete(roundId);
  }
}

export async function resolveRound(rec: RoundRecord): Promise<void> {
  if (rec.resolution || rec.failed) return;
  if (engineState.resolving.has(rec.roundId)) return;

  const now = Math.floor(Date.now() / 1000);
  if (now < rec.endTs + 3) return;

  engineState.resolving.add(rec.roundId);
  try {
    const candle = await getSettlementCandle(rec.endTs);
    if (!candle) {
      if (now > rec.endTs + 1800) {
        putRound({ ...rec, failed: "settlement candle unavailable" });
        console.error(`[engine] round ${rec.roundId} void: no settlement candle`);
      }
      return;
    }

    const side: Side = candle.price > rec.strikeUsd ? "yes" : "no";
    const c = getClient();
    const ix = await c.ix.resolveMarket({
      signer: getWorker().publicKey,
      market: new PublicKey(rec.marketPda),
      side,
    });
    const sig = await sendAndConfirm(getWorker(), [ix]);

    putRound({
      ...rec,
      resolution: {
        side,
        price: candle.price,
        candleOpen: candle.candleOpen,
        candle: candle.candle,
        source: candle.source,
        txSig: sig,
        resolvedAt: Math.floor(Date.now() / 1000),
      },
    });
    console.log(
      `[engine] resolved round ${rec.roundId}: ${side.toUpperCase()} (SOL $${candle.price.toFixed(2)} vs $${rec.strikeUsd}) tx ${sig}`,
    );
  } catch (e) {
    const msg = (e as Error).message || String(e);
    engineState.lastError = msg;
    console.error(`[engine] resolve round ${rec.roundId} failed:`, msg.slice(0, 300));
  } finally {
    engineState.resolving.delete(rec.roundId);
  }
}

async function recycleLp(rec: RoundRecord) {
  if (!rec.resolution) return;
  const now = Math.floor(Date.now() / 1000);
  if (now < rec.resolution.resolvedAt + 45) return;
  const last = engineState.recycleAt.get(rec.marketPda) || 0;
  if (last && now - last < 3600) return;
  engineState.recycleAt.set(rec.marketPda, now);

  const c = getClient();
  const market = new PublicKey(rec.marketPda);
  const signer = getWorker().publicKey;
  try {
    const ix = await c.ix.claimLpResiduals({ signer, market });
    await sendAndConfirm(getWorker(), [ix]);
  } catch (e) {
    // no residuals / already claimed — fine
  }
  try {
    const ix = await c.ix.claimWinnings({ signer, market });
    await sendAndConfirm(getWorker(), [ix]);
    console.log(`[engine] recycled LP capital for round ${rec.roundId}`);
  } catch (e) {
    // nothing to claim
  }
}

async function accrueOpen(rec: RoundRecord) {
  if (rec.resolution || rec.failed) return;
  const now = Math.floor(Date.now() / 1000);
  if (now >= rec.endTs) return;
  const last = engineState.accrueAt.get(rec.marketPda) || 0;
  if (now - last < 240) return;
  engineState.accrueAt.set(rec.marketPda, now);
  try {
    const c = getClient();
    const ix = await c.ix.accrue({ market: new PublicKey(rec.marketPda) });
    await sendAndConfirm(getWorker(), [ix]);
  } catch {
    /* best effort */
  }
}

let ticking = false;

export async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  const t0 = Date.now();
  const now = Math.floor(Date.now() / 1000);
  let ok = true;
  try {
    const cur = roundIdAt(now);

    // 1) resolve anything due
    for (const r of allRounds()) {
      if (r.resolution || r.failed) continue;
      if (now < r.endTs + 3) continue;
      await resolveRound(r);
    }

    // 2) open the current round (and the next one once we are 60s from the end)
    await ensureRound(cur);
    if (roundEnd(cur) - now < 60) await ensureRound(cur + 1);

    // 3) keep markets warm, sample prices, recycle LP capital
    for (const r of allRounds().slice(0, 8)) {      await accrueOpen(r);
      if (!r.resolution && !r.failed) {
        const live = await readMarket(r.marketPda, 2000);
        if (live) {
          const hist = r.priceHistory || [];
          const last = hist[hist.length - 1];
          if (!last || now - last.t >= 20) {
            putRound({ ...r, priceHistory: [...hist, { t: now, p: Number(live.priceYes.toFixed(4)) }].slice(-160) });
          }
        }
      }
      await recycleLp(r);
    }

    // 4) anchor the book to spot (reference market maker)
    await priceAllOpen();
  } catch (e) {
    ok = false;
    engineState.lastError = (e as Error).message;
    console.error("[engine] tick failed:", e);
  } finally {
    if (ok) engineState.lastError = null;
    engineState.lastTickAt = Date.now();
    engineState.lastTickMs = Date.now() - t0;
    ticking = false;
  }
}


let timer: NodeJS.Timeout | null = null;
let watchdog: NodeJS.Timeout | null = null;

export function startEngine(intervalMs = 15_000) {
  if (timer) return;
  console.log(`[engine] starting · program ${PM_AMM_PROGRAM_ID} · round ${ROUND_SECONDS}s · seed $${env.seedUsdc}`);
  void tick();
  timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  watchdog = setInterval(() => {
    if (engineState.lastTickAt && Date.now() - engineState.lastTickAt > 90_000) {
      console.warn("[engine] watchdog: no completed tick in 90s, retrying");
      engineState.lastTickAt = Date.now();
      void tick();
    }
  }, 30_000);
  watchdog.unref?.();
}

export function stopEngine() {
  if (timer) clearInterval(timer);
  if (watchdog) clearInterval(watchdog);
  timer = null;
  watchdog = null;
}

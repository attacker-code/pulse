import { Router } from "express";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  createTransferInstruction,
  getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { connection, programId, readMarket } from "./solana";
import { getRound, loadStore, persist, putRound, recentRounds } from "./store";
import { deriveMarketPda, deriveNoMint, deriveYesMint } from "./pmamm";import { engineState, tick, workerPubkey } from "./engine";
import { getSpot } from "./settle";
import { env, loadWorkerKeypair } from "./env";
import { indexerState } from "./indexer";
import {
  APP_NAME,
  FAUCET_AMOUNT_USDC,
  FAUCET_COOLDOWN_SECONDS,
  MARKET_ID_NAMESPACE,
  ROUND_SECONDS,
  USDC_DECIMALS,
} from "../shared/config";
import { roundEnd, roundIdAt, roundStart, utcLabel } from "../shared/rounds";
import type { PositionView, RoundView, Side, Stats } from "../shared/types";

export const api = Router();

function viewFromRecord(rec: ReturnType<typeof getRound>, live: Awaited<ReturnType<typeof readMarket>>, now: number, spot: number | null): RoundView | null {
  if (!rec) return null;
  const status = rec.resolution
    ? "resolved"
    : rec.failed
      ? "void"
      : now < rec.endTs
        ? "open"
        : "closed";
  const priceYes = rec.resolution ? (rec.resolution.side === "yes" ? 1 : 0) : live?.priceYes ?? 0.5;
  return {
    ...rec,
    status,
    priceYes,
    reserveYes: live?.reserveYes ?? 0,
    reserveNo: live?.reserveNo ?? 0,
    poolUsdc: live?.poolUsdc ?? 0,
    lEff: live?.lEff ?? 0,
    secondsLeft: rec.endTs - now,
    totalLpShares: live?.totalLpShares ?? 0,
    spotUsd: spot,
    title: `SOL > $${rec.strikeUsd} at ${utcLabel(rec.endTs)}`,
  };
}

/** Public-safe RPC label: never expose provider keys in a response. */
function safeRpcLabel(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return "configured";
  }
}

api.get("/health", async (_req, res) => {
  let workerBalance: number | null = null;
  let worker: string | null = null;
  try {
    worker = workerPubkey();
    if (worker) workerBalance = (await connection.getBalance(new PublicKey(worker))) / LAMPORTS_PER_SOL;
  } catch {
    /* ignore */
  }
  res.json({
    ok: true,
    app: APP_NAME,
    cluster: env.cluster,
    rpc: safeRpcLabel(env.rpcUrl),
    programId: env.programId,
    collateralMint: env.collateralMint,
    worker,
    workerBalance,
    solLow: workerBalance !== null && workerBalance < env.minSolToCreate,
    /** Rough remaining demo time at the current 15-minute cadence. */
    runwayHours:
      workerBalance !== null
        ? Math.max(0, ((workerBalance - env.minSolToCreate) / env.roundCostSol) * 0.25)
        : null,
    engine: {
      lastTickAt: engineState.lastTickAt,
      lastTickMs: engineState.lastTickMs,
      lastError: engineState.lastError,
      skipped: Object.fromEntries(engineState.skipped),
    },
    indexer: indexerState,
    roundsInStore: recentRounds(1000).length,
    now: Math.floor(Date.now() / 1000),
  });
});

api.get("/config", (_req, res) => {
  res.json({
    app: APP_NAME,
    cluster: env.cluster,
    rpcUrl: "/api/rpc",
    programId: env.programId,
    collateralMint: env.collateralMint,
    usdcDecimals: USDC_DECIMALS,
    roundSeconds: ROUND_SECONDS,
    seedUsdc: env.seedUsdc,
    faucet: {
      enabled: env.faucetEnabled,
      amountUsdc: FAUCET_AMOUNT_USDC,
      cooldownSeconds: FAUCET_COOLDOWN_SECONDS,
    },
  });
});

api.get("/rounds", async (req, res) => {
  const limit = Math.min(32, Math.max(1, Number(req.query.limit || 16)));
  const now = Math.floor(Date.now() / 1000);
  const cur = roundIdAt(now);

  // include the live round even if it was just created
  const records = recentRounds(limit);
  const seen = new Set(records.map((r) => r.roundId));
  if (!seen.has(cur)) {
    const live = getRound(cur);
    if (live) records.unshift(live);
  }

  let spot: number | null = null;
  try {
    spot = await getSpot();
  } catch {
    spot = null;
  }

  const views = await Promise.all(
    records.slice(0, limit).map(async (r) => {
      const live = await readMarket(r.marketPda);
      return viewFromRecord(r, live, now, spot);
    }),
  );

  res.json({
    now,
    spotUsd: spot,
    currentRoundId: cur,
    nextRoundAt: roundEnd(cur),
    rounds: views.filter(Boolean),
  });
});

api.get("/round/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "bad round id" });
  const rec = getRound(id);
  const now = Math.floor(Date.now() / 1000);
  if (!rec) {
    return res.json({
      round: {
        roundId: id,
        status: now < roundStart(id) ? "scheduled" : "void",
        startTs: roundStart(id),
        endTs: roundEnd(id),
      },
      now,
    });
  }
  let spot: number | null = null;
  try {
    spot = await getSpot();
  } catch {
    spot = null;
  }
  const live = await readMarket(rec.marketPda);
  res.json({ round: viewFromRecord(rec, live, now, spot), now, spotUsd: spot });
});

api.get("/stats", async (_req, res) => {
  const s = loadStore();
  const rounds = Object.values(s.rounds);
  const now = Math.floor(Date.now() / 1000);
  const traders = Object.values(s.traders);
  const stats: Stats = {
    rounds: rounds.length,
    openRounds: rounds.filter((r) => !r.resolution && !r.failed && now < r.endTs).length,
    resolvedRounds: rounds.filter((r) => r.resolution).length,
    volumeUsdc: traders.reduce((a, t) => a + t.volumeUsdc, 0),
    traders: traders.length,
    trades: traders.reduce((a, t) => a + t.trades, 0),
    seedUsdc: rounds.reduce((a, r) => a + r.seedUsdc, 0),
    accuracyPct: null,
  };
  res.json(stats);
});

api.get("/leaderboard", (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
  const rows = Object.values(loadStore().traders)
    .sort((a, b) => b.volumeUsdc - a.volumeUsdc)
    .slice(0, limit);
  res.json({ traders: rows });
});

api.get("/positions", async (req, res) => {
  const wallet = String(req.query.wallet || "");
  try {
    new PublicKey(wallet);
  } catch {
    return res.status(400).json({ error: "bad wallet" });
  }
  const now = Math.floor(Date.now() / 1000);
  const rounds = recentRounds(12);

  const balances = new Map<string, number>();
  for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    try {
      const accs = await connection.getParsedTokenAccountsByOwner(new PublicKey(wallet), { programId });
      for (const a of accs.value) {
        const info = a.account.data as any;
        const mint = info?.parsed?.info?.mint as string;
        const amt = Number(info?.parsed?.info?.tokenAmount?.uiAmountString || 0);
        if (mint) balances.set(mint, amt);
      }
    } catch {
      /* ignore */
    }
  }

  const positions: PositionView[] = [];
  for (const r of rounds) {
    const yes = balances.get(r.yesMint) || 0;
    const no = balances.get(r.noMint) || 0;
    if (yes <= 0 && no <= 0) continue;
    const claimable = Boolean(r.resolution);
    const winningsUsdc = r.resolution
      ? r.resolution.side === "yes"
        ? yes
        : no
      : 0;
    positions.push({ roundId: r.roundId, yes, no, claimable, winningsUsdc });
  }
  res.json({ wallet, positions, now });
});

const faucetIps = new Map<string, number>();
const rpcIps = new Map<string, { n: number; at: number }>();

/**
 * JSON-RPC proxy. The Helius key stays on the server; the browser talks to
 * /api/rpc and the server forwards the call. Keeps the key out of the bundle.
 */
api.post("/rpc", async (req, res) => {
  const ip = clientIp(req);
  const now = Date.now();
  const bucket = rpcIps.get(ip) || { n: 0, at: now };
  if (now - bucket.at > 10_000) {
    bucket.n = 0;
    bucket.at = now;
  }
  bucket.n += 1;
  rpcIps.set(ip, bucket);
  if (bucket.n > 80) return res.status(429).json({ jsonrpc: "2.0", error: { code: 429, message: "rate limited" }, id: null });

  try {
    const upstream = await fetch(env.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req.body),
    });
    const text = await upstream.text();
    res.status(upstream.status).type("application/json").send(text);
  } catch (e) {
    res.status(502).json({ jsonrpc: "2.0", error: { code: -32000, message: (e as Error).message }, id: null });
  }
});

function clientIp(req: any): string {
  const cf = req.headers?.["cf-connecting-ip"];
  if (typeof cf === "string" && cf) return cf;
  const xf = req.headers?.["x-forwarded-for"];
  if (typeof xf === "string" && xf) return xf.split(",")[0].trim();
  return req.ip || "unknown";
}

api.post("/faucet", async (req, res) => {
  if (!env.faucetEnabled) return res.status(403).json({ error: "faucet disabled" });
  const wallet = String(req.body?.wallet || "");
  let owner: PublicKey;
  try {
    owner = new PublicKey(wallet);
  } catch {
    return res.status(400).json({ error: "bad wallet" });
  }

  const s = loadStore();
  const now = Math.floor(Date.now() / 1000);
  const last = s.faucet[wallet] || 0;
  if (now - last < FAUCET_COOLDOWN_SECONDS) {
    return res.status(429).json({
      error: "faucet cooldown",
      retryInSeconds: FAUCET_COOLDOWN_SECONDS - (now - last),
    });
  }
  if (s.faucetTotalUsdc + FAUCET_AMOUNT_USDC > 4000) {
    return res.status(503).json({ error: "faucet empty — ask in the hackathon chat" });
  }
  const ip = clientIp(req);
  const lastIp = faucetIps.get(ip) || 0;
  // Light anti-hammer throttle; the per-wallet and global caps do the real work.
  if (now - lastIp < 10) {
    return res.status(429).json({ error: "faucet cooldown", retryInSeconds: 10 - (now - lastIp) });
  }

  try {
    const payer = loadWorkerKeypair();
    const mint = new PublicKey(env.collateralMint);
    const mintInfo = await connection.getAccountInfo(mint);
    const tokenProgram = mintInfo?.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;

    const from = await getOrCreateAssociatedTokenAccount(connection, payer, mint, payer.publicKey, false, "confirmed", undefined, tokenProgram);
    const to = await getOrCreateAssociatedTokenAccount(connection, payer, mint, owner, false, "confirmed", undefined, tokenProgram);

    const amount = BigInt(Math.round(FAUCET_AMOUNT_USDC * 10 ** USDC_DECIMALS));
    const tx = new Transaction();
    let sentSol = 0;
    try {
      const bal = await connection.getBalance(owner);
      const already = s.faucetSol?.[wallet];
      const workerBal = await connection.getBalance(payer.publicKey);
      if (bal < 0.02 * LAMPORTS_PER_SOL && !already && workerBal > 0.5 * LAMPORTS_PER_SOL) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: payer.publicKey,
            toPubkey: owner,
            lamports: Math.round(0.05 * LAMPORTS_PER_SOL),
          }),
        );
        sentSol = 0.05;
      }
    } catch {
      /* SOL drip is best-effort */
    }
    tx.add(createTransferInstruction(from.address, to.address, payer.publicKey, amount, [], tokenProgram));
    tx.feePayer = payer.publicKey;
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.sign(payer);
    const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await connection.confirmTransaction(sig, "confirmed");

    s.faucet[wallet] = now;
    s.faucetTotalUsdc += FAUCET_AMOUNT_USDC;
    if (sentSol > 0) {
      s.faucetSol ||= {};
      s.faucetSol[wallet] = now;
    }
    faucetIps.set(ip, now);
    persist();
    res.json({ ok: true, signature: sig, amountUsdc: FAUCET_AMOUNT_USDC, sol: sentSol });
  } catch (e) {
    console.error("[faucet] failed:", e);
    res.status(500).json({ error: (e as Error).message });
  }
});

/** Ops: recover all of a wallet's positions by finding markets that hold its mints. */
api.post("/admin/recover-wallet", async (req, res) => {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  let owner: PublicKey;
  try {
    owner = new PublicKey(String(req.query.wallet || ""));
  } catch {
    return res.status(400).json({ error: "bad wallet" });
  }

  const mints = new Set<string>();
  for (const tokenProgram of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    try {
      const accs = await connection.getParsedTokenAccountsByOwner(owner, { programId: tokenProgram });
      for (const a of accs.value) {
        const info = (a.account.data as any)?.parsed?.info;
        const mint = info?.mint as string;
        if (mint && mint !== env.collateralMint) mints.add(mint);
      }
    } catch {
      /* ignore */
    }
  }

  const found: number[] = [];
  const markets: string[] = [];
  for (const mint of mints) {
    for (const offset of [80, 112]) {
      // 80 = yesMint, 112 = noMint in the Market account layout
      let accounts: { pubkey: PublicKey }[] = [];
      try {
        const res = await connection.getProgramAccounts(programId, {
          filters: [{ dataSize: 592 }, { memcmp: { offset, bytes: mint } }],
        });
        accounts = res as unknown as { pubkey: PublicKey }[];
      } catch (e) {
        console.warn("[recover] getProgramAccounts failed:", (e as Error).message.slice(0, 120));
        continue;
      }
      for (const { pubkey } of accounts) {
        const live = await readMarket(pubkey.toBase58(), 0);
        if (!live || !live.name.startsWith("SOL > $")) continue;
        const roundId = roundIdAt(live.endTs - 1);
        markets.push(pubkey.toBase58());
        if (getRound(roundId)) continue;
        putRound({
          roundId,
          marketId: 0,
          marketPda: pubkey.toBase58(),
          yesMint: deriveYesMint(programId, pubkey).toBase58(),
          noMint: deriveNoMint(programId, pubkey).toBase58(),
          strikeUsd: live.strikeUsd ?? 0,
          startTs: live.startTs || roundStart(roundId),
          endTs: live.endTs,
          createdAt: live.startTs || roundStart(roundId),
          createSig: "recovered-wallet",
          seedUsdc: 0,
          authority: "",
        });
        found.push(roundId);
      }
    }
  }
  persist();
  res.json({ ok: true, mints: [...mints], markets: [...new Set(markets)], found: [...new Set(found)] });
});

/** Ops: rebuild missing rounds from chain state (after a store loss/seed race). */
api.post("/admin/reconcile", async (req, res) => {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const now = Math.floor(Date.now() / 1000);
  const cur = roundIdAt(now);
  const from = Number(req.query.from || cur - 64);
  const to = Number(req.query.to || cur + 1);
  let added = 0;
  let scanned = 0;
  const found: number[] = [];

  for (let roundId = Math.max(0, from); roundId <= to; roundId++) {
    if (getRound(roundId)) continue;
    scanned++;
    const marketId = MARKET_ID_NAMESPACE + roundId;
    const pda = deriveMarketPda(programId, marketId);
    const live = await readMarket(pda.toBase58(), 0);
    if (!live || !live.name.startsWith("SOL > $")) continue;
    putRound({
      roundId,
      marketId,
      marketPda: pda.toBase58(),
      yesMint: deriveYesMint(programId, pda).toBase58(),
      noMint: deriveNoMint(programId, pda).toBase58(),
      strikeUsd: live.strikeUsd ?? 0,
      startTs: roundStart(roundId),
      endTs: live.endTs,
      createdAt: live.startTs || roundStart(roundId),
      createSig: "reconciled",
      seedUsdc: env.seedUsdc,
      authority: workerPubkey() || "",
    });
    added++;
    found.push(roundId);
  }
  persist();
  res.json({ ok: true, scanned, added, found });
});

/** Ops: drop a round from the local ledger (e.g. a foreign market collision). */
api.post("/admin/rounds/:id/delete", (req, res) => {
  const secret = process.env.ADMIN_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const s = loadStore();
  const id = String(req.params.id);
  const existed = Boolean(s.rounds[id]);
  delete s.rounds[id];
  persist();
  res.json({ ok: true, deleted: existed, id });
});

/** Manual tick for demos / cron fallbacks. Guarded by a bearer token. */
api.post("/tick", async (req, res) => {  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  await tick();
  res.json({ ok: true, at: Date.now() });
});

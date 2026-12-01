import { PublicKey } from "@solana/web3.js";
import crypto from "node:crypto";
import bs58 from "bs58";
import { connection } from "./solana";
import { allRounds, bumpTrader, hasSeenSignature, markSignature, persist } from "./store";
import { env } from "./env";
import { workerPubkey } from "./engine";

const SWAP_DISC = crypto.createHash("sha256").update("global:swap").digest().subarray(0, 8);

let timer: NodeJS.Timeout | null = null;
let running = false;

export const indexerState = {
  lastRunAt: 0,
  lastError: null as string | null,
  indexed: 0,
};

/**
 * Lightweight on-chain indexer: for every recent Pulse market, walk its
 * signatures and derive trader volume from SPL token balance deltas.
 * It deliberately avoids a database and instruction decoding — the token
 * deltas are the same numbers the UI shows, and they cannot be faked.
 */
async function runOnce() {
  if (running) return;
  running = true;
  try {
    const worker = workerPubkey();
    const rounds = allRounds().slice(0, 24);
    const byMarket = new Map(rounds.map((r) => [r.marketPda, r]));

    let budget = 45;
    for (const r of rounds) {
      if (budget <= 0) break;
      let sigs: Awaited<ReturnType<typeof connection.getSignaturesForAddress>> = [];
      try {
        sigs = await connection.getSignaturesForAddress(new PublicKey(r.marketPda), { limit: 40 });
      } catch {
        continue;
      }
      for (const s of sigs) {
        if (budget <= 0) break;
        if (s.err) continue;
        if (hasSeenSignature(s.signature)) continue;
        markSignature(s.signature);
        budget -= 1;

        try {
          const tx = await connection.getParsedTransaction(s.signature, {
            maxSupportedTransactionVersion: 0,
            commitment: "confirmed",
          });
          if (!tx || !tx.meta) continue;
          const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
          if (!keys.includes(r.marketPda)) continue;

          // Only swaps count as volume — claims, deposits and faucet transfers
          // also move USDC but are not trades.
          const isSwap = tx.transaction.message.instructions.some((ix) => {
            if (!("programId" in ix) || !ix.programId.equals(new PublicKey(env.programId))) return false;
            if (!("data" in ix) || typeof ix.data !== "string") return false;
            try {
              const raw = Uint8Array.from(bs58.decode(ix.data));
              return raw.length >= 8 && SWAP_DISC.every((b, i) => raw[i] === b);
            } catch {
              return false;
            }
          });
          if (!isSwap) continue;

          const signers = new Set(
            tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey.toBase58()),
          );

          const pre = tx.meta.preTokenBalances || [];
          const post = tx.meta.postTokenBalances || [];
          const postByKey = new Map(post.map((b) => [`${b.accountIndex}`, b]));

          for (const b of pre) {
            const after = postByKey.get(`${b.accountIndex}`);
            if (!after) continue;
            if (after.mint !== b.mint) continue;
            const owner = after.owner || b.owner;
            if (!owner || owner === worker) continue;
            if (!signers.has(owner)) continue;
            const delta =
              Number(after.uiTokenAmount.uiAmountString) - Number(b.uiTokenAmount.uiAmountString);
            if (!Number.isFinite(delta) || Math.abs(delta) < 0.000001) continue;
            const round = byMarket.get(r.marketPda);
            if (!round) continue;
            // Only count collateral (USDC) movement, not YES/NO token movement.
            const isCollateral = after.mint === env.collateralMint;
            if (!isCollateral) continue;
            bumpTrader(owner, {
              volumeUsdc: Math.abs(delta),
              netUsdc: delta,
              roundId: round.roundId,
              at: s.blockTime || Math.floor(Date.now() / 1000),
            });
            indexerState.indexed += 1;
          }
        } catch (e) {
          /* skip individual tx */
        }
      }
    }
    persist();
    indexerState.lastRunAt = Date.now();
  } catch (e) {
    indexerState.lastError = (e as Error).message;
    console.error("[indexer] failed:", e);
  } finally {
    running = false;
  }
}

export function startIndexer(intervalMs = 30_000) {
  if (timer) return;
  console.log("[indexer] starting");
  setTimeout(() => void runOnce(), 5_000).unref?.();
  timer = setInterval(() => void runOnce(), intervalMs);
  timer.unref?.();
}

export function stopIndexer() {
  if (timer) clearInterval(timer);
  timer = null;
}

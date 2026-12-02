import { ComputeBudgetProgram, Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "./anchor";
import { PmAmmClient, i80f48ToNumber, poolValue, priceFromReserves } from "./pmamm";
import type { PmAmmClientT } from "./pmamm";
import { env } from "./env";

/** Every RPC call gets a hard timeout so a single hung request can't freeze the engine. */
const fetchWithTimeout = ((input: any, init: any = {}) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(20_000) })) as any;

export const connection = new Connection(env.rpcUrl, {
  commitment: "confirmed",
  confirmTransactionInitialTimeout: 60_000,
  fetch: fetchWithTimeout,
});

export const programId = new PublicKey(env.programId);
export const collateralMint = new PublicKey(env.collateralMint);

const readOnly = PmAmmClient.readOnly(connection, programId, collateralMint);

export function signingClient(kp: Keypair): PmAmmClientT {
  const provider = new AnchorProvider(connection, new Wallet(kp), {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, programId, collateralMint);
}

/**
 * Sign, send and confirm with the blockheight strategy (HTTP polling).
 * Anchor's default path uses a WebSocket signature subscription, which is the
 * one thing that can hang forever on a headless host.
 */
export async function sendAndConfirm(kp: Keypair, ixs: TransactionInstruction[]): Promise<string> {
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs,
  );
  tx.feePayer = kp.publicKey;
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(kp);
  const sig = await connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  const conf = await connection.confirmTransaction(
    { signature: sig, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  if (conf.value.err) throw new Error(`transaction ${sig} failed: ${JSON.stringify(conf.value.err)}`);
  return sig;
}

export interface LiveMarket {
  pda: string;
  startTs: number;
  endTs: number;
  name: string;
  strikeUsd: number | null;
  priceYes: number;
  reserveYes: number;
  reserveNo: number;
  poolUsdc: number;
  totalLpShares: number;
  resolved: boolean;
  winningSide: "yes" | "no" | null;
  lEff: number;
}

const cache = new Map<string, { at: number; value: LiveMarket | null }>();

export async function readMarket(pda: string, ttlMs = 4000): Promise<LiveMarket | null> {
  const hit = cache.get(pda);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;

  let value: LiveMarket | null = null;
  try {
    const m = await readOnly.fetchMarket(new PublicKey(pda));
    if (m) {
      const now = Math.floor(Date.now() / 1000);
      const endTs = Number(m.endTs.toString());
      const lZero = i80f48ToNumber(m.lZero);
      const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
      const x = i80f48ToNumber(m.reserveYes);
      const y = i80f48ToNumber(m.reserveNo);
      const priceYes = Number.isFinite(x) && Number.isFinite(y) && lEff > 0 ? priceFromReserves(x, y, lEff) : 0.5;
      const name = Buffer.from(m.name.filter((b) => b !== 0)).toString("utf8");
      const strikeMatch = /SOL > \$(\d+(?:\.\d+)?)/.exec(name);
      value = {
        pda,
        startTs: Number(m.startTs.toString()),
        endTs,
        name,
        strikeUsd: strikeMatch ? Number(strikeMatch[1]) : null,
        priceYes: clamp01(priceYes),
        reserveYes: x,
        reserveNo: y,
        poolUsdc: poolValue(clamp01(priceYes), lEff) / 1e6,
        totalLpShares: i80f48ToNumber(m.totalLpShares),
        resolved: Boolean(m.resolved),
        winningSide: m.resolved ? (Number(m.winningSide) === 1 ? "yes" : "no") : null,
        lEff,
      };
    }
  } catch (e) {
    console.warn("[market] read failed", pda, (e as Error).message);
  }
  cache.set(pda, { at: Date.now(), value });
  return value;
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(0.999, Math.max(0.001, n));
}

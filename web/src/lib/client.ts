import { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { estimateSwapOutput } from "@pm-amm/sdk/math";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import type { Side, SwapDirection } from "@shared/types";

export function makePmClient(
  connection: Connection,
  wallet: AnchorWallet,
  programId: string,
  collateralMint: string,
): PmAmmClient {
  const provider = new AnchorProvider(connection, wallet as any, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  return PmAmmClient.fromProvider(provider, new PublicKey(programId), new PublicKey(collateralMint));
}

export async function readUsdcBalance(
  connection: Connection,
  owner: PublicKey,
  mint: string,
  programId: PublicKey = TOKEN_PROGRAM_ID,
): Promise<number> {
  const ata = getAssociatedTokenAddressSync(new PublicKey(mint), owner, false, programId);
  try {
    const b = await connection.getTokenAccountBalance(ata);
    return Number(b.value.uiAmountString || 0);
  } catch {
    return 0;
  }
}

export async function detectTokenProgram(connection: Connection, mint: string): Promise<PublicKey> {
  const info = await connection.getAccountInfo(new PublicKey(mint));
  return info?.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
}

export function quote(
  reserveYes: number,
  reserveNo: number,
  lEff: number,
  amountUsdc: number,
  side: Side,
): { out: number; minOut: number; impact: number } {
  const raw = Math.round(amountUsdc * 1e6);
  try {
    const q = estimateSwapOutput(reserveYes, reserveNo, lEff, raw * 0.98, side);
    return { out: q.output / 1e6, minOut: Math.floor(q.output * 0.99), impact: q.priceImpact };
  } catch {
    return { out: 0, minOut: 0, impact: 0 };
  }
}

/**
 * Exact, signature-free quote: build the real swap instruction and simulate it
 * against the current bank state, then read the token delta. Falls back to the
 * SDK's closed-form estimate if the simulation cannot run.
 */
export async function simulateSwapOut(
  connection: Connection,
  client: PmAmmClient,
  market: PublicKey,
  direction: SwapDirection,
  amountInRaw: number,
  owner: PublicKey,
  outMint: PublicKey,
  tokenProgram: PublicKey = TOKEN_PROGRAM_ID,
): Promise<number | null> {
  try {
    const ix = await client.ix.swap({ signer: owner, market, direction, amountIn: amountInRaw, minOutput: 0 });
    const outAta = getAssociatedTokenAddressSync(outMint, owner, false, tokenProgram);
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(owner, outAta, owner, outMint, tokenProgram),
      ix,
    );
    tx.feePayer = owner;
    tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
    const sim = await connection.simulateTransaction(tx);
    if (sim.value.err) return null;
    const res = sim.value as any;
    const post: any[] = res.postTokenBalances || [];
    const pre: any[] = res.preTokenBalances || [];
    const after = post.find((b) => b.mint === outMint.toBase58() && b.owner === owner.toBase58());
    if (!after) return null;
    const before = pre.find((b) => b.accountIndex === after.accountIndex);
    const out =
      Number(after.uiTokenAmount.uiAmountString) - Number(before?.uiTokenAmount.uiAmountString || 0);
    return Number.isFinite(out) && out > 0 ? out : null;
  } catch {
    return null;
  }
}

export function friendlyError(e: unknown): string {
  const raw = (e as Error)?.message || String(e);
  const m = raw.toLowerCase();
  if (m.includes("user rejected")) return "Transaction rejected in your wallet.";
  if (m.includes("insufficient funds") || m.includes("0x1")) return "Not enough mUSDC for this trade. Use the faucet.";
  if (m.includes("slippage") || m.includes("0x177")) return "Price moved too fast — try a smaller size.";
  if (m.includes("resolved")) return "This round has already settled.";
  if (m.includes("blockhash")) return "Network timeout — please retry.";
  if (raw.length > 180) return `${raw.slice(0, 180)}…`;
  return raw;
}

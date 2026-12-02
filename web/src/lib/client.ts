import { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { estimateSwapOutput } from "@pm-amm/sdk/math";
import { ComputeBudgetProgram, Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import type { Side, SwapDirection } from "@shared/types";

/**
 * Send instructions with blockheight-based confirmation (HTTP polling).
 * The pm-AMM SDK's `send.*` helpers use the legacy signature subscription,
 * which needs a WebSocket; this path works through our HTTP RPC proxy and
 * gives us control over the ATA setup.
 */
export async function sendInstructions(
  connection: Connection,
  wallet: AnchorWallet,
  ixs: TransactionInstruction[],
): Promise<string> {
  const owner = wallet.publicKey!;
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    ...ixs,
  );
  tx.feePayer = owner;
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  const signed = await wallet.signTransaction(tx);
  const sig = await connection.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  const conf = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (conf.value.err) throw new Error(`Transaction failed: ${JSON.stringify(conf.value.err)}`);
  return sig;
}

export async function ataInstructions(
  connection: Connection,
  owner: PublicKey,
  mints: string[],
): Promise<TransactionInstruction[]> {
  const ixs: TransactionInstruction[] = [];
  for (const mint of mints) {
    const mintKey = new PublicKey(mint);
    const program = await detectTokenProgram(connection, mint);
    const ata = getAssociatedTokenAddressSync(mintKey, owner, false, program);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mintKey, program));
  }
  return ixs;
}

export async function buyOutcome(
  connection: Connection,
  wallet: AnchorWallet,
  client: PmAmmClient,
  round: { marketPda: string; yesMint: string; noMint: string },
  side: Side,
  amountUsdc: number,
  minOutRaw: number,
): Promise<string> {
  const owner = wallet.publicKey!;
  const market = new PublicKey(round.marketPda);
  const ix = await client.ix.swap({
    signer: owner,
    market,
    direction: side === "yes" ? "usdcToYes" : "usdcToNo",
    amountIn: Math.round(amountUsdc * 1e6),
    minOutput: minOutRaw,
  });
  // pm-AMM's swap expects BOTH outcome accounts to exist, even the one you
  // are not buying. Create them idempotently in the same transaction.
  const atas = await ataInstructions(connection, owner, [round.yesMint, round.noMint]);
  return sendInstructions(connection, wallet, [...atas, ix]);
}

export async function sellOutcome(
  connection: Connection,
  wallet: AnchorWallet,
  client: PmAmmClient,
  round: { marketPda: string; yesMint: string; noMint: string },
  side: Side,
  tokensHeld: number,
  minOutRaw: number,
): Promise<string> {
  const owner = wallet.publicKey!;
  const ix = await client.ix.swap({
    signer: owner,
    market: new PublicKey(round.marketPda),
    direction: side === "yes" ? "yesToUsdc" : "noToUsdc",
    amountIn: Math.floor(tokensHeld * 1e6),
    minOutput: minOutRaw,
  });
  const atas = await ataInstructions(connection, owner, [round.yesMint, round.noMint]);
  return sendInstructions(connection, wallet, [...atas, ix]);
}

export async function claimWinnings(
  connection: Connection,
  wallet: AnchorWallet,
  client: PmAmmClient,
  marketPda: string,
): Promise<string> {
  const ix = await client.ix.claimWinnings({ signer: wallet.publicKey!, market: new PublicKey(marketPda) });
  return sendInstructions(connection, wallet, [ix]);
}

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
  yesMint: string,
  noMint: string,
  outMint: PublicKey,
): Promise<number | null> {
  try {
    const ix = await client.ix.swap({ signer: owner, market, direction, amountIn: amountInRaw, minOutput: 0 });
    const atas = await ataInstructions(connection, owner, [yesMint, noMint]);
    const tx = new Transaction().add(...atas, ix);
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
  const code = raw.match(/Error Code: (\w+)\. Error Number: (\d+)/);
  const logs = ((e as any)?.logs as string[] | undefined) || [];
  const logLine = logs.find((l) => /Error Code|Error Message|failed|Error:/i.test(l));
  if (code) return `${code[1]} (${code[2]})${logLine ? ` — ${logLine.slice(0, 120)}` : ""}`;
  if (m.includes("insufficient funds")) return "Not enough mUSDC for this trade. Use the faucet.";
  if (m.includes("slippage") || m.includes("0x177")) return "Price moved too fast — try a smaller size.";
  if (m.includes("resolved")) return "This round has already settled.";
  if (m.includes("blockhash")) return "Network timeout — please retry.";
  if (logLine) return logLine.slice(0, 220);
  if (raw.length > 200) return `${raw.slice(0, 200)}…`;
  return raw;
}

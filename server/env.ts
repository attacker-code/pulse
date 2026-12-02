import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import { Keypair } from "@solana/web3.js";
import { DEVNET_USDC_MINT, MAINNET_USDC_MINT, DEFAULT_SEED_USDC, PM_AMM_PROGRAM_ID } from "../shared/config";

function bool(v: string | undefined, dflt: boolean) {
  if (v === undefined) return dflt;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export const env = {
  port: Number(process.env.PORT || 8787),
  rpcUrl: process.env.RPC_URL || "https://api.devnet.solana.com",
  cluster: (process.env.PULSE_CLUSTER || "devnet") as "devnet" | "mainnet",
  programId: process.env.PM_AMM_PROGRAM_ID || PM_AMM_PROGRAM_ID,
  collateralMint:
    process.env.COLLATERAL_MINT ||
    ((process.env.PULSE_CLUSTER || "devnet") === "mainnet" ? MAINNET_USDC_MINT : DEVNET_USDC_MINT),
  seedUsdc: Number(process.env.SEED_USDC || DEFAULT_SEED_USDC),
  minSolToCreate: Number(process.env.MIN_SOL_TO_CREATE || 0.25),
  /** Measured cost of one round: market + 2 mints + vault + 2 Metaplex metadata. */
  roundCostSol: Number(process.env.ROUND_COST_SOL || 0.028),
  workerEnabled: bool(process.env.WORKER_ENABLED, true),
  indexerEnabled: bool(process.env.INDEXER_ENABLED, true),
  faucetEnabled: bool(process.env.FAUCET_ENABLED, true),
  autoTopUp: bool(process.env.AUTO_TOP_UP, (process.env.PULSE_CLUSTER || "devnet") !== "mainnet"),
  topUpUrl: process.env.TOP_UP_URL || "https://pm-amm-devnet.vercel.app/api/faucet",
  pricerEnabled: bool(process.env.PRICER_ENABLED, true),
  pricerSigma: Number(process.env.PRICER_SIGMA || 1.2),
  pricerEdge: Number(process.env.PRICER_EDGE || 0.1),
  pricerClipUsdc: Number(process.env.PRICER_CLIP_USDC || 0.6),
  pricerMaxTradesPerRound: Number(process.env.PRICER_MAX_TRADES || 4),
  dataFile: process.env.DATA_FILE || path.resolve(process.cwd(), "data/pulse.json"),
  keypairPath: process.env.WORKER_KEYPAIR || path.resolve(process.cwd(), "devnet-wallet.json"),
  publicAppUrl: process.env.PUBLIC_APP_URL || "http://localhost:5173",
};

export function loadWorkerKeypair(): Keypair {
  const raw = env.keypairPath;
  if (!raw) throw new Error("WORKER_KEYPAIR is not set");
  if (raw.trim().startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  }
  if (fs.existsSync(raw)) {
    const txt = fs.readFileSync(raw, "utf8").trim();
    if (txt.startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(txt)));
  }
  throw new Error(`keypair not found: ${raw}`);
}

/**
 * Pulse — protocol constants.
 * Everything here is safe to import from both the browser and the server.
 */

/** pm-AMM program (same address on devnet and mainnet). */
export const PM_AMM_PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";

/** Devnet mock USDC used as collateral (6 decimals). */
export const DEVNET_USDC_MINT = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";

/** Mainnet USDC — only used when PULSE_CLUSTER=mainnet (not for this build). */
export const MAINNET_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const USDC_DECIMALS = 6;

/** One Pulse round = 15 minutes, aligned to the wall clock. */
export const ROUND_SECONDS = 15 * 60;

/** Minimum market lifetime enforced by pm-AMM (seconds). */
export const MIN_MARKET_SECONDS = 300;

/** App name + product copy. */
export const APP_NAME = "Pulse";
export const APP_TAGLINE = "The market closes every 15 minutes.";

/**
 * pm-AMM market ids are global per program, so a raw timestamp collides with
 * other teams building on the same deployment. Pulse namespaces every id:
 * `marketId = 7_919_000_000_000 + roundId` (fits in a JS safe integer and u64).
 */
export const MARKET_ID_NAMESPACE = 7_919_000_000_000;

/** Default liquidity Pulse seeds into every round (human USDC units). */
export const DEFAULT_SEED_USDC = 10;

/** Faucet: how much test USDC a new wallet gets, and the cooldown. */
export const FAUCET_AMOUNT_USDC = 25;
export const FAUCET_COOLDOWN_SECONDS = 60 * 60;

/** Settlement source. */
export const SETTLEMENT_SOURCE = "Coinbase SOL-USD 1m candle";

/** Links used in the UI. */
export const LINKS = {
  github: "https://github.com/",
  pmamm: "https://predict-pm-amm.dev",
  paper: "https://www.paradigm.xyz/2024/11/pm-amm",
  explorer: "https://solscan.io",
} as const;

export function explorerTx(sig: string, cluster: "devnet" | "mainnet" = "devnet") {
  return `${LINKS.explorer}/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}`;
}
export function explorerAccount(addr: string, cluster: "devnet" | "mainnet" = "devnet") {
  return `${LINKS.explorer}/account/${addr}${cluster === "devnet" ? "?cluster=devnet" : ""}`;
}

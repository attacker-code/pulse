export type Side = "yes" | "no";
export type SwapDirection = "usdcToYes" | "usdcToNo" | "yesToUsdc" | "noToUsdc" | "yesToNo" | "noToYes";

export type RoundStatus = "scheduled" | "open" | "closed" | "resolved" | "void";

export interface Resolution {
  side: Side;
  /** Settlement price in USD. */
  price: number;
  /** Open time (unix seconds) of the 1m candle used. */
  candleOpen: number;
  /** Raw candle: [time, low, high, open, close, volume]. */
  candle: number[];
  source: string;
  txSig: string;
  resolvedAt: number;
}

export interface RoundRecord {
  roundId: number;
  marketId: number;
  marketPda: string;
  yesMint: string;
  noMint: string;
  strikeUsd: number;
  startTs: number;
  endTs: number;
  createdAt: number;
  createSig: string;
  seedUsdc: number;
  authority: string;
  resolution?: Resolution;
  failed?: string;
  /** Sampled YES probability, used for the round chart. */
  priceHistory?: { t: number; p: number }[];
}

export interface RoundView extends RoundRecord {
  status: RoundStatus;
  /** YES probability 0..1 derived from on-chain reserves + time-decayed liquidity. */
  priceYes: number;
  reserveYes: number;
  reserveNo: number;
  /** Mark-to-market pool value in USDC. */
  poolUsdc: number;
  /** Time-decayed liquidity parameter, in collateral base units. */
  lEff: number;
  /** Seconds until endTs (negative after expiry). */
  secondsLeft: number;
  totalLpShares: number;
  /** Live SOL/USD spot at read time (for context). */
  spotUsd: number | null;
  title: string;
}

export interface TraderStats {
  wallet: string;
  trades: number;
  volumeUsdc: number;
  rounds: number;
  /** Net USDC spent on buys minus received on sells (from indexed swaps). */
  netUsdc: number;
  lastTradeAt: number;
}

export interface Stats {
  rounds: number;
  openRounds: number;
  resolvedRounds: number;
  volumeUsdc: number;
  traders: number;
  trades: number;
  seedUsdc: number;
  accuracyPct: number | null;
}

export interface PositionView {
  roundId: number;
  yes: number;
  no: number;
  claimable: boolean;
  winningsUsdc: number;
}

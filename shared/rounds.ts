import { ROUND_SECONDS } from "./config";

/** Unix second → round id. Rounds are aligned to 00:00, 00:15, 00:30, 00:45 UTC. */
export function roundIdAt(unixSeconds: number): number {
  return Math.floor(unixSeconds / ROUND_SECONDS);
}

export function roundStart(roundId: number): number {
  return roundId * ROUND_SECONDS;
}

export function roundEnd(roundId: number): number {
  return (roundId + 1) * ROUND_SECONDS;
}

/** The round currently trading (ends at the next quarter hour). */
export function currentRoundId(now = Math.floor(Date.now() / 1000)): number {
  return roundIdAt(now);
}

/** Round ids from `current - back` to `current + ahead`, newest first. */
export function recentRoundIds(back: number, ahead = 1, now = Math.floor(Date.now() / 1000)): number[] {
  const cur = roundIdAt(now);
  const ids: number[] = [];
  for (let i = cur + ahead; i >= cur - back; i--) ids.push(i);
  return ids;
}

/** Round to the nearest whole dollar — the strike a 15-minute market opens at. */
export function strikeFromSpot(spot: number): number {
  return Math.max(1, Math.round(spot));
}

/**
 * The 1-minute candle that ends at `endTs` (open time = endTs - 60).
 * Its close is the settlement price.
 */
export function settlementCandleOpen(endTs: number): number {
  return endTs - 60;
}

export function marketName(strikeUsd: number, endTs: number): string {
  const d = new Date(endTs * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `SOL > $${strikeUsd.toFixed(0)} at ${hh}:${mm} UTC`;
}

export function roundTitle(strikeUsd: number, endTs: number): string {
  return marketName(strikeUsd, endTs);
}

const NAME_RE = /^SOL > \$(\d+(?:\.\d+)?) at (\d{2}):(\d{2}) UTC$/;

export function parseMarketName(name: string): { strikeUsd: number; hhmm: string } | null {
  const m = NAME_RE.exec(name.trim());
  if (!m) return null;
  return { strikeUsd: Number(m[1]), hhmm: `${m[2]}:${m[3]}` };
}

/** "14:32:07" style countdown. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** UTC clock label for a timestamp, e.g. "15:30 UTC". */
export function utcLabel(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

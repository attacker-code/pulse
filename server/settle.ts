import { SETTLEMENT_SOURCE } from "../shared/config";
import { settlementCandleOpen } from "../shared/rounds";

const COINBASE = "https://api.exchange.coinbase.com";
const BINANCE = "https://api.binance.com";

let spotCache: { at: number; value: number } | null = null;

async function jget(url: string, timeoutMs = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "user-agent": "pulse-hackathon/1.0", accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Live SOL/USD spot, cached for 8s. */
export async function getSpot(): Promise<number> {
  if (spotCache && Date.now() - spotCache.at < 8000) return spotCache.value;
  try {
    const t = (await jget(`${COINBASE}/products/SOL-USD/ticker`)) as { price?: string };
    const p = Number(t.price);
    if (Number.isFinite(p) && p > 0) {
      spotCache = { at: Date.now(), value: p };
      return p;
    }
  } catch {
    /* fall through */
  }
  try {
    const rows = (await jget(`${BINANCE}/api/v3/ticker/price?symbol=SOLUSDT`)) as { price?: string };
    const p = Number(rows.price);
    if (Number.isFinite(p) && p > 0) {
      spotCache = { at: Date.now(), value: p };
      return p;
    }
  } catch {
    /* ignore */
  }
  if (spotCache) return spotCache.value;
  throw new Error("no spot price available");
}

export interface CandleResult {
  price: number;
  candle: number[];
  candleOpen: number;
  source: string;
}

/**
 * Deterministic settlement: the close of the 1-minute candle that ENDS at `endTs`
 * (open time = endTs - 60). The candle must already be closed.
 *
 * Primary: Coinbase SOL-USD. Fallback: Binance SOLUSDT.
 */
export async function getSettlementCandle(endTs: number): Promise<CandleResult | null> {
  const open = settlementCandleOpen(endTs);
  const now = Math.floor(Date.now() / 1000);
  // candle closes at open + 60; wait 3s for the exchange to finalize it
  if (now < open + 63) return null;

  const startIso = new Date(open * 1000).toISOString();
  const endIso = new Date((open + 60) * 1000).toISOString();

  try {
    const rows = (await jget(
      `${COINBASE}/products/SOL-USD/candles?granularity=60&start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`,
    )) as number[][];
    const row = rows.find((r) => Number(r[0]) === open);
    if (row && Number.isFinite(Number(row[4]))) {
      return {
        price: Number(row[4]),
        candle: row.map(Number),
        candleOpen: open,
        source: SETTLEMENT_SOURCE,
      };
    }
  } catch (e) {
    console.warn("[settle] coinbase failed:", (e as Error).message);
  }

  try {
    const rows = (await jget(
      `${BINANCE}/api/v3/klines?symbol=SOLUSDT&interval=1m&startTime=${open * 1000}&endTime=${(open + 60) * 1000}&limit=1`,
    )) as (string | number)[][];
    const r = rows[0];
    if (r && Number(r[0]) === open * 1000) {
      const close = Number(r[4]);
      if (Number.isFinite(close)) {
        return {
          price: close,
          candle: [Number(r[0]) / 1000, Number(r[3]), Number(r[2]), Number(r[1]), close, Number(r[5])],
          candleOpen: open,
          source: "Binance SOLUSDT 1m candle (fallback)",
        };
      }
    }
  } catch (e) {
    console.warn("[settle] binance failed:", (e as Error).message);
  }

  return null;
}

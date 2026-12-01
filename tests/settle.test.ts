import assert from "node:assert/strict";
import test from "node:test";
import { getSettlementCandle } from "../server/settle";

const realFetch = globalThis.fetch;

function mockFetch(handler: (url: string) => unknown) {
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    const body = handler(url);
    return {
      ok: true,
      status: 200,
      json: async () => body,
    } as any;
  }) as any;
}

test("settles from the exact 1m candle that ends at expiry", async () => {
  const end = Math.floor(Date.now() / 1000) - 10 * 60; // 10 minutes ago
  const open = end - 60;
  mockFetch((url) => {
    if (url.includes("coinbase")) {
      return [
        [open + 60, 74, 75, 74.5, 74.8, 10],
        [open, 73, 74, 73.2, 73.53, 861.34],
        [open - 60, 72, 73, 72.5, 73.0, 5],
      ];
    }
    return [];
  });
  try {
    const r = await getSettlementCandle(end);
    assert.ok(r);
    assert.equal(r!.candleOpen, open);
    assert.equal(r!.price, 73.53);
    assert.match(r!.source, /Coinbase/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("falls back to Binance when Coinbase has no candle", async () => {
  const end = Math.floor(Date.now() / 1000) - 10 * 60;
  const open = end - 60;
  mockFetch((url) => {
    if (url.includes("coinbase")) return [];
    return [[open * 1000, "73.1", "73.6", "73.0", "73.47", "12"]];
  });
  try {
    const r = await getSettlementCandle(end);
    assert.ok(r);
    assert.equal(r!.price, 73.47);
    assert.match(r!.source, /Binance/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("does not settle before the candle is closed", async () => {
  const end = Math.floor(Date.now() / 1000) + 60;
  assert.equal(await getSettlementCandle(end), null);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  roundIdAt,
  roundStart,
  roundEnd,
  strikeFromSpot,
  settlementCandleOpen,
  marketName,
  parseMarketName,
  countdown,
  utcLabel,
} from "../shared/rounds";
import { ROUND_SECONDS } from "../shared/config";

test("rounds are aligned to 15 minutes", () => {
  assert.equal(ROUND_SECONDS, 900);
  assert.equal(roundIdAt(0), 0);
  assert.equal(roundIdAt(899), 0);
  assert.equal(roundIdAt(900), 1);
  assert.equal(roundStart(1995729), 1995729 * 900);
  assert.equal(roundEnd(1995729) - roundStart(1995729), 900);
});

test("strike is the nearest dollar, never below 1", () => {
  assert.equal(strikeFromSpot(73.41), 73);
  assert.equal(strikeFromSpot(73.5), 74);
  assert.equal(strikeFromSpot(0.2), 1);
});

test("settlement uses the candle that ends at expiry", () => {
  const end = 1796157000; // 20:30:00 UTC
  assert.equal(settlementCandleOpen(end), end - 60);
  assert.equal(utcLabel(end), "20:30 UTC");
  assert.equal(utcLabel(settlementCandleOpen(end)), "20:29 UTC");
});

test("market names round-trip", () => {
  const name = marketName(73, 1796157000);
  assert.match(name, /^SOL > \$73 at 20:30 UTC$/);
  assert.deepEqual(parseMarketName(name), { strikeUsd: 73, hhmm: "20:30" });
  assert.equal(marketName.length <= 64, true);
});

test("countdown formatting", () => {
  assert.equal(countdown(65), "01:05");
  assert.equal(countdown(3600), "1:00:00");
  assert.equal(countdown(-5), "00:00");
});

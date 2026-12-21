import test from "node:test";
import assert from "node:assert/strict";
import {
  checkNegativeStockPolicy,
  computeFifoCost,
  computeWeightedAverageRate,
} from "../lib/marg/inventory-math.ts";

test("FIFO valuation consumes oldest batch first", () => {
  const batches = [
    { availableQty: 10, purchaseRate: 100 },
    { availableQty: 10, purchaseRate: 150 },
  ];
  const res = computeFifoCost(batches, 14, 150);
  // 10 * 100 + 4 * 150 = 1600, avg = 114.29
  assert.equal(res.totalCost, 1600);
  assert.equal(res.avgRate, 114.29);
});

test("Weighted average valuation computes blended rate", () => {
  const batches = [
    { availableQty: 10, purchaseRate: 100 },
    { availableQty: 30, purchaseRate: 140 },
  ];
  // (1000 + 4200) / 40 = 130
  assert.equal(computeWeightedAverageRate(batches, 99), 130);
});

test("Negative stock policy blocks when BLOCK and warns when WARN", () => {
  assert.throws(
    () => checkNegativeStockPolicy("BLOCK", 5, 8, "GPS Tracker"),
    /Negative stock blocked/
  );
  const warn = checkNegativeStockPolicy("WARN", 5, 8, "GPS Tracker");
  assert.equal(warn.allowed, true);
  assert.match(warn.warning || "", /Negative stock warning/);
});

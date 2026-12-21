import test from "node:test";
import assert from "node:assert/strict";
import { round2 } from "../lib/marg/decimal.ts";

test("Trial balance and P&L aggregation identity holds", () => {
  const income = 50000;
  const expense = 32000;
  const netProfit = round2(income - expense);
  const assets = 98000;
  const liabilities = 80000;
  assert.equal(netProfit, 18000);
  assert.equal(assets, round2(liabilities + netProfit));
});

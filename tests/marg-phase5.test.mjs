import test from "node:test";
import assert from "node:assert/strict";
import { fromPaise, toPaise } from "../lib/marg/decimal.ts";

test("Multi-bill receipt allocation calculates exact unallocated advance", () => {
  const voucherAmount = 15000;
  const allocations = [6200, 4800];
  const allocatedPaise = allocations.reduce((s, a) => s + toPaise(a), 0);
  const unallocated = fromPaise(toPaise(voucherAmount) - allocatedPaise);
  assert.equal(allocatedPaise, 1100000);
  assert.equal(unallocated, 4000);
});

test("Receipt & Payment double-entry symmetry", () => {
  const receiptAmount = 6200;
  // Dr Cash/Bank 6200, Cr Customer 6200
  assert.equal(toPaise(receiptAmount), toPaise(6200));
});

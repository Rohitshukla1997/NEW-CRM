import test from "node:test";
import assert from "node:assert/strict";
import { toPaise, fromPaise, round2, sumPaise } from "../lib/marg/decimal.ts";

test("decimal paise arithmetic avoids IEEE-754 drift", () => {
  assert.equal(toPaise(0.1) + toPaise(0.2), 30);
  assert.equal(fromPaise(toPaise(0.1) + toPaise(0.2)), 0.3);
  assert.equal(round2(10000.005), 10000.01);
  assert.equal(sumPaise([10000, 900, 900]), 1180000);
});

test("balanced sales invoice double-entry math matches 11800", () => {
  const debitTotalPaise = sumPaise([11800]);
  const creditTotalPaise = sumPaise([10000, 900, 900]);
  assert.equal(debitTotalPaise, creditTotalPaise);
  assert.equal(fromPaise(debitTotalPaise), 11800);
});

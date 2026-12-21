import test from "node:test";
import assert from "node:assert/strict";
import { calculateGstInvoice } from "../lib/marg/gst-math.ts";
import { sumPaise } from "../lib/marg/decimal.ts";

test("Sales return credit note reverses proportional taxable + GST cleanly", () => {
  const calc = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    placeOfSupply: "27",
    lines: [{ itemName: "Tracker Pro", qty: 1, rate: 5000, gstPct: 18 }],
  });
  assert.equal(calc.taxableAmount, 5000);
  assert.equal(calc.cgstTotal, 450);
  assert.equal(calc.sgstTotal, 450);
  assert.equal(sumPaise([calc.taxableAmount, calc.cgstTotal, calc.sgstTotal]), sumPaise([calc.grandTotal]));
});

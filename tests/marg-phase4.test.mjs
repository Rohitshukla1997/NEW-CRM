import test from "node:test";
import assert from "node:assert/strict";
import { calculateGstInvoice } from "../lib/marg/gst-math.ts";
import { sumPaise } from "../lib/marg/decimal.ts";

test("Sales invoice posting journal lines balance to grandTotal", () => {
  const calc = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    placeOfSupply: "27-Maharashtra",
    freight: 250,
    lines: [
      { itemName: "Tracker Pro", qty: 2, rate: 5000, discountPct: 10, gstPct: 18 },
    ],
  });
  // taxable = 9000, cgst = 810, sgst = 810, freight = 250 -> grandTotal = 10870
  assert.equal(calc.taxableAmount, 9000);
  assert.equal(calc.cgstTotal, 810);
  assert.equal(calc.sgstTotal, 810);
  assert.equal(calc.grandTotal, 10870);

  const debitPaise = sumPaise([calc.grandTotal]);
  const creditPaise = sumPaise([
    calc.taxableAmount + calc.freight + calc.otherCharges,
    calc.cgstTotal,
    calc.sgstTotal,
    calc.igstTotal,
    calc.cessTotal,
    calc.roundOff > 0 ? calc.roundOff : 0,
  ]);
  assert.equal(debitPaise, creditPaise);
});

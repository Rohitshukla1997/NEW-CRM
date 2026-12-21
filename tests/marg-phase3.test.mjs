import test from "node:test";
import assert from "node:assert/strict";
import { calculateGstInvoice, validateGstin } from "../lib/marg/gst-math.ts";

test("Intrastate regular supply splits 18% GST into 9% CGST + 9% SGST", () => {
  const res = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    placeOfSupply: "27-Maharashtra",
    lines: [{ itemName: "GPS Tracker", qty: 1, rate: 10000, gstPct: 18 }],
  });
  assert.equal(res.treatment, "INTRASTATE");
  assert.equal(res.taxableAmount, 10000);
  assert.equal(res.cgstTotal, 900);
  assert.equal(res.sgstTotal, 900);
  assert.equal(res.igstTotal, 0);
  assert.equal(res.grandTotal, 11800);
});

test("Interstate supply applies full 18% IGST", () => {
  const res = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    partyGstin: "29ABCDE1234F1Z1",
    lines: [{ itemName: "GPS Tracker", qty: 2, rate: 5000, gstPct: 18 }],
  });
  assert.equal(res.treatment, "INTERSTATE");
  assert.equal(res.cgstTotal, 0);
  assert.equal(res.sgstTotal, 0);
  assert.equal(res.igstTotal, 1800);
  assert.equal(res.grandTotal, 11800);
});

test("Tax-inclusive pricing extracts base taxable value accurately", () => {
  const res = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    placeOfSupply: "27",
    lines: [{ itemName: "SIM Plan", qty: 1, rate: 1180, gstPct: 18, isTaxInclusive: true }],
  });
  assert.equal(res.taxableAmount, 1000);
  assert.equal(res.cgstTotal, 90);
  assert.equal(res.sgstTotal, 90);
  assert.equal(res.grandTotal, 1180);
});

test("Exempt and nil-rated supplies carry zero GST", () => {
  const res = calculateGstInvoice({
    supplierGstin: "27ABCDE1234F1Z5",
    supplyType: "EXEMPT",
    lines: [{ itemName: "Exempt Service", qty: 1, rate: 2500, gstPct: 18 }],
  });
  assert.equal(res.treatment, "ZERO_OR_EXEMPT");
  assert.equal(res.cgstTotal + res.sgstTotal + res.igstTotal, 0);
  assert.equal(res.grandTotal, 2500);
});

test("GSTIN format validation extracts state code", () => {
  const good = validateGstin("27abcde1234f1z5");
  assert.equal(good.valid, true);
  assert.equal(good.stateCode, "27");

  const bad = validateGstin("INVALID123");
  assert.equal(bad.valid, false);
});

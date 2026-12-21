import test from "node:test";
import assert from "node:assert/strict";
import { round2, sumPaise } from "../lib/marg/decimal.ts";
import { evaluateMargPermission } from "../lib/marg/permissions.ts";

test("Daily expense with discount + 18% input GST + partial payment balances", () => {
  const gross = 1200;
  const discount = 200;
  const taxable = round2(gross - discount); // 1000
  const gst = round2((taxable * 18) / 100); // 180
  const cgst = round2(gst / 2); // 90
  const sgst = round2(gst - cgst); // 90
  const total = round2(taxable + gst); // 1180

  const paid = 500;
  const payable = round2(total - paid); // 680

  // Debits: Expense 1000 + CGST 90 + SGST 90 = 1180
  // Credits: Cash/Bank 500 + Vendor Payable 680 = 1180
  assert.equal(sumPaise([taxable, cgst, sgst]), sumPaise([paid, payable]));
});

test("Expense Maker-Checker blocks creator from self-approving", () => {
  const mgr = {
    id: "emp-1",
    hierarchyLevel: 5,
    tier: "MANAGER",
    department: "FINANCE",
    allowedModules: ["deals"],
  };
  const decision = evaluateMargPermission(mgr, {
    permission: "accounts.voucher.approve",
    createdById: "emp-1",
    requiresMakerChecker: true,
  });
  assert.equal(decision.allowed, false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMargPermission } from "../lib/marg/permissions.ts";

test("L8 External has read-only access and cannot create or post", () => {
  const ext = {
    id: "u8",
    hierarchyLevel: 8,
    tier: "EXTERNAL",
    department: "EXTERNAL",
    allowedModules: ["deals"],
  };
  assert.equal(evaluateMargPermission(ext, { permission: "sales.invoice.view" }).allowed, true);
  assert.equal(evaluateMargPermission(ext, { permission: "sales.invoice.create" }).allowed, false);
});

test("L3-L7 cannot access another company when scoped to a specific companyId", () => {
  const mgr = {
    id: "u5",
    hierarchyLevel: 5,
    tier: "MANAGER",
    department: "FINANCE",
    companyId: "cmp-A",
    allowedModules: ["deals"],
  };
  assert.equal(
    evaluateMargPermission(mgr, { permission: "sales.invoice.create", targetCompanyId: "cmp-A" }).allowed,
    true
  );
  assert.equal(
    evaluateMargPermission(mgr, { permission: "sales.invoice.create", targetCompanyId: "cmp-B" }).allowed,
    false
  );
});

test("Maker-Checker blocks creator from approving own transaction", () => {
  const dir = {
    id: "u1",
    hierarchyLevel: 1,
    tier: "DIRECTOR",
    department: "GOVERNANCE",
    allowedModules: ["deals"],
  };
  const decision = evaluateMargPermission(dir, {
    permission: "sales.invoice.approve",
    createdById: "u1",
    requiresMakerChecker: true,
  });
  assert.equal(decision.allowed, false);
  assert.match(decision.reason, /Maker-Checker/);
});

test("Period close/reopen restricted to L0-L3", () => {
  const deptHead = {
    id: "u4",
    hierarchyLevel: 4,
    tier: "DEPARTMENT_HEAD",
    department: "FINANCE",
    allowedModules: ["deals"],
  };
  const cfo = {
    id: "u3",
    hierarchyLevel: 3,
    tier: "CSUITE",
    department: "FINANCE",
    allowedModules: ["deals"],
  };
  assert.equal(evaluateMargPermission(deptHead, { permission: "accounts.period.close" }).allowed, false);
  assert.equal(evaluateMargPermission(cfo, { permission: "accounts.period.close" }).allowed, true);
});

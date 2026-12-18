import { describe, expect, test } from "bun:test";
import type { Connection } from "mongoose";
import {
  assertCanManageTarget,
  assertMakerChecker,
  checkExplicitHrmsPolicy,
  collectSubordinateIds,
  resolveHrmsScope,
  type HrmsActorScope,
} from "../../lib/hrms/scope";
import { maskEmployeeRecord } from "../../lib/hrms/repositories/employee.repo";
import {
  CreateDocumentSchema,
  CreateEmployeeSchema,
  TransferEmployeeSchema,
  UpdateEmployeeSchema,
} from "../../lib/hrms/dto/employee.dto";
import type { SessionUser } from "../../types/auth.types";

function makeActor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "u-actor",
    tenantId: "t-1",
    tenantName: "NovaCRM",
    email: "actor@novacrm.io",
    name: "Actor",
    roleCode: "MANAGER",
    roleTitle: "Engineering Manager",
    tier: "MANAGER",
    hierarchyLevel: 5,
    department: "OPERATIONS",
    allowedModules: [],
    tokenVersion: 1,
    ...overrides,
  };
}

function makeMockConn({
  policies = [],
  users = [],
}: {
  policies?: unknown[];
  users?: unknown[];
}): Connection {
  const mockPolicyModel = {
    find: () => ({
      lean: async () => policies,
    }),
  };
  const mockUserModel = {
    schema: {
      path: () => true,
    },
    find: () => ({
      select: () => ({
        lean: async () => users,
      }),
    }),
  };
  return {
    models: {
      Policy: mockPolicyModel,
      User: mockUserModel,
    },
  } as unknown as Connection;
}

describe("Phase 1 HRMS RBAC & Scope Engine", () => {
  const orgNodes = [
    { _id: "l2", name: "CEO", email: "ceo@x.com", tier: "CEO", hierarchyLevel: 2, department: "GOVERNANCE", managerId: "l1" },
    { _id: "l3-a", name: "CTO", email: "cto@x.com", tier: "CSUITE", hierarchyLevel: 3, department: "OPERATIONS", managerId: "l2" },
    { _id: "l3-b", name: "CFO", email: "cfo@x.com", tier: "CSUITE", hierarchyLevel: 3, department: "FINANCE", managerId: "l2" },
    { _id: "l4-a", name: "Eng Head", email: "head@x.com", tier: "DEPT_HEAD", hierarchyLevel: 4, department: "OPERATIONS", managerId: "l3-a" },
    { _id: "l5-a", name: "Eng Mgr", email: "mgr@x.com", tier: "MANAGER", hierarchyLevel: 5, department: "OPERATIONS", managerId: "l4-a" },
    { _id: "l6-a", name: "Tech Lead", email: "lead@x.com", tier: "TEAM_LEAD", hierarchyLevel: 6, department: "OPERATIONS", managerId: "l5-a" },
    { _id: "l7-a", name: "Dev 1", email: "dev1@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS", managerId: "l6-a" },
    { _id: "l7-b", name: "Accountant", email: "acc@x.com", tier: "STAFF", hierarchyLevel: 7, department: "FINANCE", managerId: "l3-b" },
  ];

  test("collectSubordinateIds traverses L3 -> L7 subtree without leaking sibling branches", () => {
    const subs = collectSubordinateIds("l3-a", orgNodes);
    expect(subs.has("l4-a")).toBe(true);
    expect(subs.has("l5-a")).toBe(true);
    expect(subs.has("l6-a")).toBe(true);
    expect(subs.has("l7-a")).toBe(true);
    // Sibling branch and superior must NOT be included
    expect(subs.has("l3-b")).toBe(false);
    expect(subs.has("l7-b")).toBe(false);
    expect(subs.has("l2")).toBe(false);
  });

  test("collectSubordinateIds handles cyclic reportingTo safely", () => {
    const cyclic = [
      { _id: "a", name: "A", email: "a@x.com", tier: "MANAGER", hierarchyLevel: 5, department: "OPS", managerId: "b" },
      { _id: "b", name: "B", email: "b@x.com", tier: "TEAM_LEAD", hierarchyLevel: 6, department: "OPS", managerId: "a" },
    ];
    const subs = collectSubordinateIds("a", cyclic);
    expect(subs.has("b")).toBe(true);
    expect(subs.has("a")).toBe(true);
  });

  test("checkExplicitHrmsPolicy enforces DENY-overrides-ALLOW", async () => {
    const conn = makeMockConn({
      policies: [
        { name: "Allow Read", effect: "ALLOW", scope: "company", maskedFields: [] },
        { name: "Deny HR", effect: "DENY", scope: "company", maskedFields: ["baseSalary"] },
      ],
    });
    const res = await checkExplicitHrmsPolicy(conn, makeActor(), "Employee", "read");
    expect(res.denied).toBe(true);
    expect(res.allowedCrossDept).toBe(false);
    expect(res.reason).toContain("Deny HR");
  });

  test("resolveHrmsScope denies cross-dept when explicit DENY overrides ALLOW", async () => {
    const conn = makeMockConn({
      policies: [
        { name: "Allow Cross", effect: "ALLOW", scope: "company", maskedFields: [] },
        { name: "Block List", effect: "DENY", scope: "own", maskedFields: ["baseSalary"] },
      ],
      users: orgNodes,
    });
    const scope = await resolveHrmsScope(conn, makeActor({ id: "l5-a" }), "Employee", "list");
    expect(scope.isUnrestricted).toBe(false);
    expect(scope.canViewCompensation).toBe(false);
    expect(scope.maskedFields.has("baseSalary")).toBe(true);
  });

  test("resolveHrmsScope scopes L5 Manager to L6-L7 subordinates and masks salary for L7 Staff", async () => {
    const connMgr = makeMockConn({ users: orgNodes });
    const mgrScope = await resolveHrmsScope(
      connMgr,
      makeActor({ id: "l5-a", tier: "MANAGER", hierarchyLevel: 5 }),
      "Employee",
      "list"
    );
    expect(mgrScope.isUnrestricted).toBe(false);
    expect(mgrScope.subordinateUserIds.has("l6-a")).toBe(true);
    expect(mgrScope.subordinateUserIds.has("l7-a")).toBe(true);
    expect(mgrScope.subordinateUserIds.has("l4-a")).toBe(false);
    expect(mgrScope.visibleUserIds.has("l5-a")).toBe(true);

    const staffScope = await resolveHrmsScope(
      connMgr,
      makeActor({ id: "l7-a", tier: "STAFF", hierarchyLevel: 7, roleCode: "STAFF" }),
      "Employee",
      "read"
    );
    expect(staffScope.subordinateUserIds.size).toBe(0);
    expect(staffScope.canViewCompensation).toBe(false);
    expect(staffScope.maskedFields.has("baseSalary")).toBe(true);
  });

  test("assertCanManageTarget blocks self-edit on protected records and blocks higher/peer targets", () => {
    const scope: HrmsActorScope = {
      actor: makeActor({ id: "l5-a", hierarchyLevel: 5 }),
      isUnrestricted: false,
      visibleUserIds: new Set(["l5-a", "l6-a", "l7-a"]),
      subordinateUserIds: new Set(["l6-a", "l7-a"]),
      canViewCompensation: true,
      maskedFields: new Set(),
    };

    // Subordinate allowed
    expect(assertCanManageTarget(scope, "l6-a", false)).toEqual({ ok: true });
    // Self-edit blocked when allowSelf = false
    const selfEdit = assertCanManageTarget(scope, "l5-a", false);
    expect(selfEdit.ok).toBe(false);
    if (!selfEdit.ok) {
      expect(selfEdit.status).toBe(403);
      expect(selfEdit.reason).toContain("cannot modify or approve their own");
    }
    // Self-read allowed when allowSelf = true
    expect(assertCanManageTarget(scope, "l5-a", true)).toEqual({ ok: true });
    // Out-of-scope / higher target blocked
    const higherTarget = assertCanManageTarget(scope, "l4-a", false);
    expect(higherTarget.ok).toBe(false);
    if (!higherTarget.ok) {
      expect(higherTarget.status).toBe(403);
    }
  });

  test("assertMakerChecker prevents user from approving their own request", () => {
    const selfApprove = assertMakerChecker("u-1", "u-1");
    expect(selfApprove.ok).toBe(false);
    if (!selfApprove.ok) {
      expect(selfApprove.reason).toContain("Maker-Checker violation");
    }
    expect(assertMakerChecker("u-2", "u-1")).toEqual({ ok: true });
  });
});

describe("Phase 1 Field Masking & DTO Validation", () => {
  test("maskEmployeeRecord masks baseSalary and bankDetails for non-self viewers", () => {
    const record = {
      employeeId: "EMP-1001",
      fullName: "Dev User",
      baseSalary: 95000,
      bankDetails: {
        bankName: "HDFC Bank",
        accountHolder: "Dev User",
        accountNumber: "123456789012",
        ifsc: "HDFC0001234",
      },
    };

    const masked = maskEmployeeRecord(
      record,
      new Set(["baseSalary", "bankDetails"]),
      false
    );
    expect(masked.baseSalary).toBe("***MASKED***");
    expect((masked.bankDetails as { accountNumber: string }).accountNumber).toBe("XXXX9012");
    expect((masked.bankDetails as { ifsc: string }).ifsc).toBe("******");

    // Self-view without self_override returns unmasked
    const selfView = maskEmployeeRecord(
      record,
      new Set(["baseSalary", "bankDetails"]),
      true
    );
    expect(selfView.baseSalary).toBe(95000);
  });

  test("CreateEmployeeSchema & UpdateEmployeeSchema validate required fields and enums", () => {
    const valid = CreateEmployeeSchema.safeParse({
      fullName: "Aarav Sharma",
      email: "aarav@novacrm.io",
      designation: "Senior Engineer",
      tier: "STAFF",
      employmentType: "FULL_TIME",
      baseSalary: 80000,
    });
    expect(valid.success).toBe(true);

    const invalidEmail = CreateEmployeeSchema.safeParse({
      fullName: "Aarav",
      email: "not-an-email",
      designation: "Engineer",
    });
    expect(invalidEmail.success).toBe(false);

    const validUpdate = UpdateEmployeeSchema.safeParse({
      status: "PROBATION",
      baseSalary: 90000,
    });
    expect(validUpdate.success).toBe(true);
  });

  test("TransferEmployeeSchema & CreateDocumentSchema enforce mandatory audit fields", () => {
    const missingReason = TransferEmployeeSchema.safeParse({
      changeType: "TRANSFER",
      effectiveFrom: "2026-12-10",
      reason: "",
    });
    expect(missingReason.success).toBe(false);

    const validTransfer = TransferEmployeeSchema.safeParse({
      changeType: "PROMOTION",
      designation: "Lead Engineer",
      effectiveFrom: "2026-12-10",
      reason: "Annual performance cycle promotion",
    });
    expect(validTransfer.success).toBe(true);

    const validDoc = CreateDocumentSchema.safeParse({
      title: "Signed Offer Letter",
      category: "OFFER_LETTER",
      fileUrl: "https://cdn.example.com/offer.pdf",
    });
    expect(validDoc.success).toBe(true);
  });
});

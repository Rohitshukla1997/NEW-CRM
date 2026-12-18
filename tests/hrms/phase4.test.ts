import { describe, expect, test } from "bun:test";
import type { Connection } from "mongoose";
import {
  computeClosingBalance,
  computeLeaveDays,
  createHoliday,
  pickHighestPriorityPolicy,
  reviewLeaveApplication,
} from "../../lib/hrms/services/leave-holiday.service";
import {
  ApplyLeaveSchema,
  CreateHolidaySchema,
  CreateLeavePolicySchema,
  ReviewLeaveSchema,
} from "../../lib/hrms/dto/leave-holiday.dto";
import type { ILeavePolicy } from "../../models/hrms/LeaveHoliday";
import type { SessionUser } from "../../types/auth.types";

function makeActor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "u-mgr",
    tenantId: "t-1",
    tenantName: "NovaCRM",
    email: "mgr@novacrm.io",
    name: "Manager",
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

describe("Phase 4 Leave Policy Priority, Balance & Holiday Rules", () => {
  test("pickHighestPriorityPolicy resolves EMPLOYEE > DEPARTMENT > ORGANIZATION > TENANT_DEFAULT", () => {
    const policies = [
      {
        _id: "p-default",
        name: "Default",
        scopeLevel: "TENANT_DEFAULT",
        status: "ACTIVE",
        effectiveFrom: "2026-01-01",
        annualEntitlement: 10,
      },
      {
        _id: "p-org",
        name: "IT Org",
        scopeLevel: "ORGANIZATION",
        organizationName: "IT",
        status: "ACTIVE",
        effectiveFrom: "2026-01-01",
        annualEntitlement: 12,
      },
      {
        _id: "p-dept",
        name: "Eng Dept",
        scopeLevel: "DEPARTMENT",
        orgUnitId: "dept-1",
        status: "ACTIVE",
        effectiveFrom: "2026-01-01",
        annualEntitlement: 15,
      },
      {
        _id: "p-emp",
        name: "Emp Override",
        scopeLevel: "EMPLOYEE",
        employeeProfileId: "emp-1",
        status: "ACTIVE",
        effectiveFrom: "2026-01-01",
        annualEntitlement: 20,
      },
    ] as unknown as ILeavePolicy[];

    expect(
      pickHighestPriorityPolicy(
        policies,
        { _id: "emp-1", orgUnitId: "dept-1", organizationName: "IT" },
        "2026-12-09"
      )?.name
    ).toBe("Emp Override");

    expect(
      pickHighestPriorityPolicy(
        policies,
        { _id: "emp-2", orgUnitId: "dept-1", organizationName: "IT" },
        "2026-12-09"
      )?.name
    ).toBe("Eng Dept");

    expect(
      pickHighestPriorityPolicy(
        policies,
        { _id: "emp-3", orgUnitId: "dept-99", organizationName: "IT" },
        "2026-12-09"
      )?.name
    ).toBe("IT Org");

    expect(
      pickHighestPriorityPolicy(
        policies,
        { _id: "emp-4", orgUnitId: "dept-99", organizationName: "Sales" },
        "2026-12-09"
      )?.name
    ).toBe("Default");
  });

  test("computeLeaveDays excludes published holidays and supports half-day", () => {
    const holidays = new Set(["2026-12-10"]);
    expect(computeLeaveDays("2026-12-09", "2026-12-11", false, holidays)).toBe(2);
    expect(computeLeaveDays("2026-12-09", "2026-12-09", true, holidays)).toBe(0.5);
  });

  test("computeClosingBalance accurately subtracts used/pending/encashed/expired", () => {
    expect(
      computeClosingBalance({
        openingBalance: 12,
        accrued: 2,
        used: 3.5,
        pending: 1,
        encashed: 0,
        expired: 0,
      })
    ).toBe(9.5);
  });
});

describe("Phase 4 DTOs, Maker-Checker & Attendance Sync", () => {
  test("validates Leave & Holiday Zod schemas", () => {
    expect(
      ApplyLeaveSchema.safeParse({
        leaveTypeCode: "CL",
        startDate: "2026-12-09",
        endDate: "2026-12-10",
        reason: "Family function",
      }).success
    ).toBe(true);

    expect(
      ReviewLeaveSchema.safeParse({ action: "APPROVED", comment: "Approved" }).success
    ).toBe(true);

    expect(
      CreateLeavePolicySchema.safeParse({
        name: "Dept CL",
        scopeLevel: "DEPARTMENT",
        leaveTypeCode: "CL",
        annualEntitlement: 14,
        effectiveFrom: "2026-01-01",
      }).success
    ).toBe(true);

    expect(
      CreateHolidaySchema.safeParse({
        name: "Republic Day",
        holidayDate: "2026-01-26",
        holidayType: "NATIONAL",
      }).success
    ).toBe(true);
  });

  test("Maker-Checker blocks user from approving their own leave application", async () => {
    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => [] }) }) },
        HrmsLeaveApplication: {
          findOne: async () => ({
            _id: "app-1",
            status: "PENDING",
            appliedBy: "u-mgr",
            userId: "u-mgr",
            startDate: "2026-12-09",
          }),
        },
        HrmsLeaveBalance: {},
        HrmsAttendance: {},
        HrmsHoliday: {},
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      reviewLeaveApplication(
        conn,
        makeActor({ id: "u-mgr" }),
        "corr-l1",
        "app-1",
        { action: "APPROVED", comment: "Self approve" }
      )
    ).rejects.toThrow("Maker-Checker violation");
  });

  test("approving subordinate leave updates LeaveBalance and syncs HrmsAttendance", async () => {
    const users = [
      { _id: "u-mgr", name: "Mgr", email: "mgr@x.com", tier: "MANAGER", hierarchyLevel: 5, department: "OPERATIONS", managerId: "u-head" },
      { _id: "u-staff", name: "Staff", email: "s@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS", managerId: "u-mgr" },
    ];
    const balanceDoc = {
      openingBalance: 12,
      accrued: 0,
      used: 0,
      pending: 2,
      encashed: 0,
      expired: 0,
      closingBalance: 10,
      save: async () => {},
    };
    const syncedDates: string[] = [];

    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsLeaveApplication: {
          findOne: async () => ({
            _id: "app-2",
            employeeProfileId: "emp-staff",
            userId: "u-staff",
            employeeId: "EMP-1002",
            fullName: "Staff",
            leaveTypeCode: "CL",
            startDate: "2026-12-09",
            endDate: "2026-12-10",
            isHalfDay: false,
            totalDays: 2,
            reason: "Travel",
            status: "PENDING",
            appliedBy: "u-staff",
            approvalHistory: [],
            save: async () => {},
          }),
        },
        HrmsLeaveBalance: { findOne: async () => balanceDoc },
        HrmsHoliday: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
        HrmsAttendance: {
          findOne: () => ({ lean: async () => null }),
          findOneAndUpdate: async (_q: unknown, update: { $set: { status: string; source: string } }) => {
            expect(update.$set.status).toBe("ON_LEAVE");
            expect(update.$set.source).toBe("LEAVE_SYNC");
            syncedDates.push("synced");
          },
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await reviewLeaveApplication(
      conn,
      makeActor({ id: "u-mgr" }),
      "corr-l2",
      "app-2",
      { action: "APPROVED", comment: "Approved" }
    );

    expect(balanceDoc.pending).toBe(0);
    expect(balanceDoc.used).toBe(2);
    expect(balanceDoc.closingBalance).toBe(10);
    expect(syncedDates.length).toBe(2);
  });

  test("createHoliday prevents duplicate holiday on the same date & scope", async () => {
    const conn = {
      models: {
        HrmsHoliday: {
          findOne: () => ({ lean: async () => ({ _id: "h-existing" }) }),
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      createHoliday(conn, makeActor(), "corr-h1", {
        name: "Duplicate Day",
        holidayDate: "2026-12-25",
        holidayType: "PUBLIC",
        description: "",
        scopeType: "TENANT",
        organizationName: "",
        orgUnitId: null,
        branch: "",
        isPaidHoliday: true,
        isOptional: false,
      })
    ).rejects.toThrow("already exists");
  });
});

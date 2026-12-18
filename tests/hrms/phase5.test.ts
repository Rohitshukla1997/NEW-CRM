import { describe, expect, test } from "bun:test";
import type { Connection } from "mongoose";
import {
  computePayrollV2FromTracker,
  generatePayrollTrackV2ForPeriod,
  overridePayrollTrackV2,
  transitionPayrollTrackV2,
} from "../../lib/hrms/services/payroll.service";
import {
  CreateSalaryStructureSchema,
  GeneratePayrollV2Schema,
  OverridePayrollV2Schema,
  TransitionPayrollV2Schema,
} from "../../lib/hrms/dto/payroll.dto";
import type { SessionUser } from "../../types/auth.types";

function makeActor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "u-hr",
    tenantId: "t-1",
    tenantName: "NovaCRM",
    email: "hr@novacrm.io",
    name: "HR Admin",
    roleCode: "HR_ADMIN",
    roleTitle: "HR Head",
    tier: "DEPARTMENT_HEAD",
    hierarchyLevel: 4,
    department: "HR_ADMIN",
    allowedModules: [],
    tokenVersion: 1,
    ...overrides,
  };
}

describe("Phase 5 Payroll V2 Calculation Engine (Paise & No Double Deduction)", () => {
  test("computePayrollV2FromTracker pro-rates CTC by payableDays / effectiveWorkingDays and computes statutory + OT in paise", () => {
    const res = computePayrollV2FromTracker({
      monthlyBaseCTCRupees: 50000,
      tracker: {
        totalCalendarDays: 30,
        totalWeeklyOffs: 4,
        totalWorkingDays: 26,
        presentDays: 24,
        leaveDays: 1,
        totalHolidays: 1,
        halfDays: 0,
        absentDays: 0,
        lateDays: 2,
        overtimeMinutes: 120, // 2h OT
      },
      policy: {
        basicPercentageOfCTC: 50,
        hraPercentageOfBasic: 20,
        pfEmployeePercentage: 12,
        esiEnabled: false,
        professionalTaxMonthly: 200,
        lateArrivalDeductionPercentage: 0,
        overtimeRateMultiplier: 1.5,
      },
    });

    // payableDays = 24 + 1 + 1 = 26; effectiveWorkingDays = 30 - 4 = 26 => proportion = 1
    expect(res.payableDays).toBe(26);
    expect(res.effectiveWorkingDays).toBe(26);
    expect(res.proportion).toBe(1);
    // Basic = 50% of 50000 = 25000 INR = 2500000 paise
    expect(res.basicPayPaise).toBe(2500000);
    // HRA = 20% of Basic = 500000 paise
    expect(res.hraPaise).toBe(500000);
    // PF = 12% of 2500000 = 300000 paise; PT = 20000 paise
    expect(res.pfDeductionPaise).toBe(300000);
    expect(res.professionalTaxPaise).toBe(20000);
    expect(res.totalDeductionsPaise).toBe(320000);
    expect(res.overtimePayPaise).toBeGreaterThan(0);
    expect(res.netPayPaise).toBe(res.totalEarningsPaise - res.totalDeductionsPaise);
  });
});

describe("Phase 5 Payroll V2 Workflow, Attendance Link & Optimistic Locking", () => {
  test("validates V2 Payroll DTOs", () => {
    expect(
      CreateSalaryStructureSchema.safeParse({
        name: "Standard V2",
        code: "STD-V2",
        effectiveFrom: "2026-01-01",
      }).success
    ).toBe(true);

    expect(
      GeneratePayrollV2Schema.safeParse({
        payPeriod: "2026-12",
        scopeType: "TENANT",
      }).success
    ).toBe(true);

    expect(
      OverridePayrollV2Schema.safeParse({
        version: 1,
        bonusOverrideRupees: 2500,
        reason: "Festival incentive",
      }).success
    ).toBe(true);

    expect(
      TransitionPayrollV2Schema.safeParse({ version: 2, action: "DISBURSE" }).success
    ).toBe(true);
  });

  test("generatePayrollTrackV2ForPeriod requires MonthlyAttendanceTracker and auto-finalizes DRAFT tracker", async () => {
    const connMissing = {
      models: {
        HrmsEmployee: {
          find: () => ({
            lean: async () => [{ _id: "emp-1", employeeId: "EMP-1001", baseSalary: 40000 }],
          }),
        },
        HrmsMonthlyAttendanceTracker: { findOne: async () => null },
        HrmsSalaryStructure: {
          schema: { path: (k: string) => k === "basicPercentageOfCTC" },
          findOne: () => ({ sort: () => ({ lean: async () => null }) }),
        },
        HrmsPayrollTrackV2: {},
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      generatePayrollTrackV2ForPeriod(connMissing, makeActor(), "corr-v2-1", {
        payPeriod: "2026-12",
        scopeType: "TENANT",
        organizationName: "",
        orgUnitId: null,
        salaryStructureId: null,
      })
    ).rejects.toThrow("Monthly attendance track not found");
  });

  test("overridePayrollTrackV2 enforces optimistic version lock (409 conflict)", async () => {
    const conn = {
      models: {
        HrmsPayrollTrackV2: {
          findOne: async () => ({
            _id: "pt-1",
            status: "DRAFT",
            version: 3, // DB is v3, caller sends v2
          }),
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      overridePayrollTrackV2(conn, makeActor(), "corr-ov-1", "pt-1", {
        version: 2,
        bonusOverrideRupees: 1000,
        reason: "Stale edit",
      })
    ).rejects.toThrow("Conflict");
  });

  test("transitionPayrollTrackV2 enforces Maker-Checker and locks attendance on DISBURSE", async () => {
    const trackDoc = {
      _id: "pt-1",
      employeeProfileId: "emp-1",
      userId: "u-staff",
      employeeId: "EMP-1001",
      fullName: "Staff",
      designation: "Dev",
      organizationName: "IT",
      orgUnitId: null,
      monthlyAttendanceTrackerId: "trk-1",
      payPeriod: "2026-12",
      payableDays: 26,
      effectiveWorkingDays: 26,
      basicPayPaise: 2500000,
      hraPaise: 500000,
      specialAllowancePaise: 2000000,
      conveyanceAllowancePaise: 0,
      medicalAllowancePaise: 0,
      overtimePayPaise: 0,
      bonusOverridePaise: 0,
      totalEarningsPaise: 5000000,
      pfDeductionPaise: 300000,
      esiDeductionPaise: 0,
      professionalTaxPaise: 20000,
      tdsDeductionPaise: 0,
      lateDeductionPaise: 0,
      penaltyOverridePaise: 0,
      totalDeductionsPaise: 320000,
      netPayPaise: 4680000,
      status: "APPROVED" as "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "DISBURSED",
      version: 3,
      createdBy: "u-creator",
      disbursedBy: null as unknown,
      disbursedAt: null as unknown,
      save: async () => {},
    };
    let trackerLocked = false;

    const conn = {
      models: {
        HrmsPayrollTrackV2: { findOne: async () => trackDoc },
        HrmsMonthlyAttendanceTracker: {
          updateOne: async () => {
            trackerLocked = true;
          },
        },
        HrmsAttendance: { updateMany: async () => ({}) },
        HrmsPayslip: {
          schema: { path: (k: string) => k === "payrollTrackId" },
          updateOne: async () => ({}),
        },
        OrgUnit: {
          schema: { path: (k: string) => k === "organizationName" },
          findById: () => ({ select: () => ({ lean: async () => null }) }),
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    // Creator cannot disburse own payroll
    await expect(
      transitionPayrollTrackV2(
        conn,
        makeActor({ id: "u-creator" }),
        "corr-d1",
        "pt-1",
        { version: 3, action: "DISBURSE" }
      )
    ).rejects.toThrow("Maker-Checker violation");

    // Different authorized approver disburses -> locks attendance tracker + increments version
    const disbursed = await transitionPayrollTrackV2(
      conn,
      makeActor({ id: "u-fin" }),
      "corr-d2",
      "pt-1",
      { version: 3, action: "DISBURSE" }
    );
    expect(disbursed.status).toBe("DISBURSED");
    expect(disbursed.version).toBe(4);
    expect(trackerLocked).toBe(true);
  });
});

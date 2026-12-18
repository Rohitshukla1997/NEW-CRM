import { describe, expect, test } from "bun:test";
import type { Connection } from "mongoose";
import {
  calculateAttendanceMetrics,
  getNowIST,
  markManualAttendance,
  markSingleAttendance,
  pickAttendancePolicy,
  resolveEffectivePolicyForDate,
  reviewAttendanceCorrection,
  runAutoCheckoutBuffer,
  toggleOrCheckoutAttendance,
  transitionMonthlyTracker,
} from "../../lib/hrms/services/attendance.service";
import type { IAttendancePolicy } from "../../models/hrms/Attendance";
import {
  BulkAttendanceSchema,
  CreateCorrectionSchema,
  CsvAttendanceImportSchema,
  MarkAttendanceSchema,
  ReviewCorrectionSchema,
} from "../../lib/hrms/dto/attendance.dto";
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

describe("Phase 2 Attendance Calculation Engine", () => {
  test("computes standard 8h shift with zero late/early/overtime", () => {
    const m = calculateAttendanceMetrics({
      scheduledCheckIn: "09:30",
      scheduledCheckOut: "18:30",
      actualCheckIn: "09:30",
      actualCheckOut: "18:30",
      breakMinutes: 60,
      graceMinutes: 10,
    });
    expect(m).toEqual({
      totalWorkingMinutes: 480,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      overtimeMinutes: 0,
    });
  });

  test("computes late arrival past grace period and early departure", () => {
    const m = calculateAttendanceMetrics({
      scheduledCheckIn: "09:30",
      scheduledCheckOut: "18:30",
      actualCheckIn: "09:55",
      actualCheckOut: "17:45",
      breakMinutes: 60,
      graceMinutes: 10,
    });
    expect(m.lateMinutes).toBe(25);
    expect(m.earlyDepartureMinutes).toBe(45);
    expect(m.totalWorkingMinutes).toBe(410);
    expect(m.overtimeMinutes).toBe(0);
  });

  test("computes overtime and overnight shift duration accurately", () => {
    const ot = calculateAttendanceMetrics({
      scheduledCheckIn: "09:30",
      scheduledCheckOut: "18:30",
      actualCheckIn: "09:30",
      actualCheckOut: "20:30",
      breakMinutes: 60,
    });
    expect(ot.totalWorkingMinutes).toBe(600);
    expect(ot.overtimeMinutes).toBe(120);

    const night = calculateAttendanceMetrics({
      scheduledCheckIn: "22:00",
      scheduledCheckOut: "06:00",
      actualCheckIn: "22:00",
      actualCheckOut: "06:00",
      breakMinutes: 60,
    });
    expect(night.totalWorkingMinutes).toBe(420);
    expect(night.overtimeMinutes).toBe(0);
  });

  test("handles missing check-out punch gracefully", () => {
    const missing = calculateAttendanceMetrics({
      scheduledCheckIn: "09:30",
      scheduledCheckOut: "18:30",
      actualCheckIn: "09:50",
      actualCheckOut: "",
      graceMinutes: 10,
    });
    expect(missing.totalWorkingMinutes).toBe(0);
    expect(missing.lateMinutes).toBe(20);
  });
});

describe("Phase 2 Attendance DTO Validation", () => {
  test("validates MarkAttendanceSchema, BulkAttendanceSchema, and CsvAttendanceImportSchema", () => {
    expect(
      MarkAttendanceSchema.safeParse({
        employeeProfileId: "emp-1",
        attendanceDate: "2026-12-09",
        status: "PRESENT",
        actualCheckIn: "09:30",
        actualCheckOut: "18:30",
      }).success
    ).toBe(true);

    expect(
      MarkAttendanceSchema.safeParse({
        employeeProfileId: "emp-1",
        attendanceDate: "09-12-2026",
        status: "PRESENT",
      }).success
    ).toBe(false);

    expect(
      BulkAttendanceSchema.safeParse({
        employeeProfileIds: ["emp-1", "emp-2"],
        attendanceDate: "2026-12-09",
        status: "WFH",
      }).success
    ).toBe(true);

    expect(
      CsvAttendanceImportSchema.safeParse({
        rows: [
          {
            employeeId: "EMP-1001",
            attendanceDate: "2026-12-09",
            status: "PRESENT",
            actualCheckIn: "09:30",
            actualCheckOut: "18:30",
          },
        ],
      }).success
    ).toBe(true);
  });

  test("validates CreateCorrectionSchema and ReviewCorrectionSchema", () => {
    expect(
      CreateCorrectionSchema.safeParse({
        attendanceDate: "2026-12-09",
        requestedStatus: "PRESENT",
        reason: "Biometric scanner offline",
      }).success
    ).toBe(true);

    expect(
      ReviewCorrectionSchema.safeParse({
        decision: "APPROVED",
        reviewComment: "Verified",
      }).success
    ).toBe(true);
  });
});

describe("Phase 2 Attendance RBAC, Locking & Maker-Checker Guards", () => {
  const users = [
    { _id: "u-mgr", name: "Mgr", email: "mgr@x.com", tier: "MANAGER", hierarchyLevel: 5, department: "OPERATIONS", managerId: "u-head" },
    { _id: "u-staff", name: "Staff", email: "s@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS", managerId: "u-mgr" },
  ];

  test("blocks manager from marking their own attendance", async () => {
    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsEmployee: {
          findOne: () => ({
            lean: async () => ({
              _id: "emp-mgr",
              userId: "u-mgr",
              employeeId: "EMP-MGR",
              fullName: "Mgr",
            }),
          }),
        },
        HrmsAttendance: { findOne: async () => null },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      markSingleAttendance(conn, makeActor({ id: "u-mgr" }), "corr-1", {
        employeeProfileId: "emp-mgr",
        attendanceDate: "2026-12-09",
        status: "PRESENT",
        scheduledCheckIn: "09:30",
        scheduledCheckOut: "18:30",
        actualCheckIn: "09:30",
        actualCheckOut: "18:30",
        breakMinutes: 60,
        correctionReason: "Self mark attempt",
      })
    ).rejects.toThrow("cannot modify or approve their own");
  });

  test("blocks modifying attendance locked after payroll processing", async () => {
    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsEmployee: {
          findOne: () => ({
            lean: async () => ({
              _id: "emp-staff",
              userId: "u-staff",
              employeeId: "EMP-1002",
              fullName: "Staff",
            }),
          }),
        },
        HrmsAttendance: { findOne: async () => ({ isLocked: true }) },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      markSingleAttendance(conn, makeActor({ id: "u-mgr" }), "corr-2", {
        employeeProfileId: "emp-staff",
        attendanceDate: "2026-12-09",
        status: "PRESENT",
        scheduledCheckIn: "09:30",
        scheduledCheckOut: "18:30",
        actualCheckIn: "09:30",
        actualCheckOut: "18:30",
        breakMinutes: 60,
        correctionReason: "Post payroll edit",
      })
    ).rejects.toThrow("locked after payroll processing");
  });

  test("Maker-Checker blocks user from approving their own attendance correction", async () => {
    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        AttendanceCorrection: {
          findOne: async () => ({
            _id: "corr-req-1",
            status: "PENDING",
            requestedBy: "u-mgr",
            userId: "u-staff",
          }),
        },
        HrmsAttendance: { findOne: async () => null },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      reviewAttendanceCorrection(
        conn,
        makeActor({ id: "u-mgr" }),
        "corr-3",
        "corr-req-1",
        { decision: "APPROVED", reviewComment: "Self approval" }
      )
    ).rejects.toThrow("Maker-Checker violation");
  });
});

describe("Manual Attendance, Selfie, GPS & Toggle Guards", () => {
  const users = [
    { _id: "u-mgr", name: "Mgr", email: "mgr@x.com", tier: "MANAGER", hierarchyLevel: 5, department: "OPERATIONS", managerId: "u-head" },
    { _id: "u-staff", name: "Staff", email: "s@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS", managerId: "u-mgr" },
  ];

  test("getNowIST formats Asia/Kolkata YYYY-MM-DD and HH:MM", () => {
    const ist = getNowIST(new Date("2026-12-11T04:30:00.000Z")); // 10:00 IST
    expect(ist.date).toBe("2026-12-11");
    expect(ist.time).toBe("10:00");
  });

  test("markManualAttendance requires selfie for self-attendance and blocks duplicates", async () => {
    const connNoSelfie = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsEmployee: {
          findOne: () => ({
            lean: async () => ({
              _id: "emp-staff",
              userId: "u-staff",
              employeeId: "EMP-1002",
              fullName: "Staff",
            }),
          }),
        },
        HrmsAttendance: { findOne: () => ({ lean: async () => null }) },
        HrmsAttendancePolicy: { find: () => ({ sort: () => ({ lean: async () => [] }) }) },
        HrmsHoliday: {},
        HrmsShiftAssignment: { findOne: () => ({ sort: () => ({ lean: async () => null }) }) },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      markManualAttendance(
        connNoSelfie,
        makeActor({ id: "u-staff", tier: "STAFF", hierarchyLevel: 7 }),
        "corr-m1",
        {
          employeeProfileId: "emp-staff",
          status: "PRESENT",
          withSelfie: false,
          profileImgUrl: "",
          locationAddress: "",
          reason: "Self check-in without selfie",
        }
      )
    ).rejects.toThrow("Selfie capture is mandatory");

    const connDuplicate = {
      ...connNoSelfie,
      models: {
        ...connNoSelfie.models,
        HrmsAttendance: {
          findOne: () => ({ lean: async () => ({ status: "PRESENT", isLocked: false }) }),
        },
      },
    } as unknown as Connection;

    await expect(
      markManualAttendance(connDuplicate, makeActor({ id: "u-mgr" }), "corr-m2", {
        employeeProfileId: "emp-staff",
        attendanceDate: "2026-12-11",
        status: "PRESENT",
        withSelfie: false,
        profileImgUrl: "",
        locationAddress: "",
        reason: "Duplicate mark",
      })
    ).rejects.toThrow("Attendance already marked");
  });

  test("toggleOrCheckoutAttendance blocks self status toggle", async () => {
    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsAttendance: {
          findOne: async () => ({
            _id: "att-1",
            userId: "u-staff",
            status: "ABSENT",
            isLocked: false,
          }),
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      toggleOrCheckoutAttendance(
        conn,
        makeActor({ id: "u-staff", tier: "STAFF", hierarchyLevel: 7 }),
        "corr-t1",
        "att-1",
        { status: "PRESENT", reason: "Self toggle" }
      )
    ).rejects.toThrow("cannot modify or approve their own");
  });

  test("pickAttendancePolicy resolves DEPARTMENT > ORGANIZATION > TENANT_DEFAULT", () => {
    const policies = [
      { _id: "1", name: "Default", scopeLevel: "TENANT_DEFAULT", isActive: true },
      { _id: "2", name: "IT Org", scopeLevel: "ORGANIZATION", organizationName: "IT", isActive: true },
      { _id: "3", name: "Dev Dept", scopeLevel: "DEPARTMENT", orgUnitId: "dept-1", isActive: true },
    ] as unknown as IAttendancePolicy[];

    expect(
      pickAttendancePolicy(policies, { orgUnitId: "dept-1", organizationName: "IT" })?.name
    ).toBe("Dev Dept");
    expect(
      pickAttendancePolicy(policies, { orgUnitId: "dept-2", organizationName: "IT" })?.name
    ).toBe("IT Org");
    expect(
      pickAttendancePolicy(policies, { orgUnitId: "dept-2", organizationName: "Sales" })?.name
    ).toBe("Default");
  });

  test("markManualAttendance requires an Attendance Policy or Shift Roster before marking", async () => {
    const connNoPolicy = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsEmployee: {
          findOne: () => ({
            lean: async () => ({
              _id: "emp-staff",
              userId: "u-staff",
              employeeId: "EMP-1002",
              fullName: "Staff",
              organizationName: "IT",
            }),
          }),
        },
        HrmsAttendance: { findOne: () => ({ lean: async () => null }) },
        HrmsAttendancePolicy: { find: () => ({ sort: () => ({ lean: async () => [] }) }) },
        HrmsHoliday: { findOne: () => ({ lean: async () => null }) },
        HrmsShiftAssignment: { findOne: () => ({ sort: () => ({ lean: async () => null }) }) },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    await expect(
      markManualAttendance(connNoPolicy, makeActor({ id: "u-mgr" }), "corr-np1", {
        employeeProfileId: "emp-staff",
        attendanceDate: "2026-12-11",
        status: "PRESENT",
        withSelfie: false,
        profileImgUrl: "",
        locationAddress: "",
        reason: "Mark without policy",
      })
    ).rejects.toThrow("No Attendance Policy or Roster Shift configured");
  });

  test("otThresholdMinutes gates overtime and runAutoCheckoutBuffer caps clock-out at shift end", async () => {
    const belowThreshold = calculateAttendanceMetrics({
      scheduledCheckIn: "09:00",
      scheduledCheckOut: "18:00",
      actualCheckIn: "09:00",
      actualCheckOut: "18:30",
      breakMinutes: 60,
      otThresholdMinutes: 60,
    });
    expect(belowThreshold.overtimeMinutes).toBe(0);

    const aboveThreshold = calculateAttendanceMetrics({
      scheduledCheckIn: "09:00",
      scheduledCheckOut: "18:00",
      actualCheckIn: "09:00",
      actualCheckOut: "19:15",
      breakMinutes: 60,
      otThresholdMinutes: 60,
    });
    expect(aboveThreshold.overtimeMinutes).toBe(75);

    const openRec = {
      employeeProfileId: "emp-1",
      scheduledCheckIn: "09:00",
      scheduledCheckOut: "18:00",
      actualCheckIn: "09:00",
      actualCheckOut: "",
      breakMinutes: 60,
      status: "PRESENT",
      checkoutType: "",
      overtimeMinutes: 0,
      totalWorkingMinutes: 0,
      earlyDepartureMinutes: 0,
      history: [] as unknown[],
      save: async () => {},
    };

    const conn = {
      models: {
        HrmsAttendance: { find: async () => [openRec] },
        HrmsEmployee: {
          findById: () => ({
            select: () => ({
              lean: async () => ({ orgUnitId: null, organizationName: "IT" }),
            }),
          }),
        },
        HrmsAttendancePolicy: { find: () => ({ sort: () => ({ lean: async () => [] }) }) },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    const res = await runAutoCheckoutBuffer(
      conn,
      makeActor({ id: "u-mgr" }),
      "corr-ac1",
      "2026-12-01" // past date triggers auto-checkout immediately
    );
    expect(res.closedCount).toBe(1);
    expect(openRec.actualCheckOut).toBe("18:00");
    expect(openRec.checkoutType).toBe("AUTO_CHECKOUT");
    expect(openRec.overtimeMinutes).toBe(0);
  });

  test("transitionMonthlyTracker enforces DRAFT -> FINALIZED -> LOCKED lifecycle", async () => {
    const trackerDoc = {
      _id: "trk-1",
      employeeProfileId: "emp-1",
      employeeId: "EMP-1001",
      month: "2026-12",
      status: "DRAFT" as "DRAFT" | "FINALIZED" | "LOCKED",
      save: async () => {},
    };
    let lockedAttendance = false;

    const conn = {
      models: {
        HrmsMonthlyAttendanceTracker: { findOne: async () => trackerDoc },
        HrmsAttendance: {
          updateMany: async () => {
            lockedAttendance = true;
          },
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    // Cannot lock directly from DRAFT
    await expect(
      transitionMonthlyTracker(conn, makeActor(), "corr-t1", "trk-1", "LOCK")
    ).rejects.toThrow("FINALIZED before locking");

    await transitionMonthlyTracker(conn, makeActor(), "corr-t2", "trk-1", "FINALIZE");
    expect(trackerDoc.status).toBe("FINALIZED");

    await transitionMonthlyTracker(conn, makeActor(), "corr-t3", "trk-1", "LOCK");
    expect(trackerDoc.status).toBe("LOCKED");
    expect(lockedAttendance).toBe(true);
  });

  test("resolveEffectivePolicyForDate honors immutable shiftHistory effectiveFrom..effectiveTo", async () => {
    const morningPolicy = { _id: "pol-morn", name: "Morning Shift", checkInTime: "09:00" };
    const eveningPolicy = { _id: "pol-eve", name: "Evening Shift", checkInTime: "14:00" };

    const conn = {
      models: {
        HrmsAttendancePolicy: {
          findOne: ({ _id }: { _id: string }) => ({
            lean: async () =>
              _id === "pol-morn" ? morningPolicy : _id === "pol-eve" ? eveningPolicy : null,
          }),
          find: () => ({ sort: () => ({ lean: async () => [] }) }),
        },
      },
    } as unknown as Connection;

    const profile = {
      shiftHistory: [
        { attendancePolicyId: "pol-morn", effectiveFrom: "2026-10-01", effectiveTo: "2026-11-30" },
        { attendancePolicyId: "pol-eve", effectiveFrom: "2026-12-01", effectiveTo: null },
      ],
    };

    const octPolicy = await resolveEffectivePolicyForDate(conn, "t-1", profile, "2026-10-15");
    expect(octPolicy?.name).toBe("Morning Shift");

    const decPolicy = await resolveEffectivePolicyForDate(conn, "t-1", profile, "2026-12-11");
    expect(decPolicy?.name).toBe("Evening Shift");
  });
});

import { describe, expect, test } from "bun:test";
import type { Connection } from "mongoose";
import {
  getScopedHrAnalytics,
  resolveHrRequest,
} from "../../lib/hrms/services/phase6.service";
import {
  CreateHrRequestSchema,
  MarkNotificationsReadSchema,
  ResolveHrRequestSchema,
} from "../../lib/hrms/dto/phase6.dto";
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

describe("Phase 6 Self-Service, Analytics & Notifications", () => {
  test("validates Phase 6 Zod schemas", () => {
    expect(
      CreateHrRequestSchema.safeParse({
        category: "SALARY_CERTIFICATE",
        subject: "Need salary certificate for bank loan",
        description: "Please issue certificate for last 3 months.",
      }).success
    ).toBe(true);

    expect(
      ResolveHrRequestSchema.safeParse({
        status: "RESOLVED",
        resolutionNote: "Issued via email",
      }).success
    ).toBe(true);

    expect(
      MarkNotificationsReadSchema.safeParse({ markAll: true }).success
    ).toBe(true);
  });

  test("resolveHrRequest blocks self-resolution via Maker-Checker and notifies employee on valid resolution", async () => {
    const users = [
      { _id: "u-hr", name: "HR", email: "hr@x.com", tier: "DEPARTMENT_HEAD", hierarchyLevel: 4, department: "HR_ADMIN", managerId: "u-ceo" },
      { _id: "u-staff", name: "Staff", email: "s@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS", managerId: "u-hr" },
    ];
    let notifiedUserId = "";
    const reqDoc = {
      _id: "req-1",
      userId: "u-staff",
      employeeId: "EMP-1002",
      subject: "Address update",
      status: "OPEN",
      resolutionNote: "",
      resolvedBy: null as unknown,
      resolvedAt: null as unknown,
      save: async () => {},
    };

    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: { schema: { path: () => true }, find: () => ({ select: () => ({ lean: async () => users }) }) },
        HrmsHrRequest: { findOne: async () => reqDoc },
        HrmsNotification: {
          create: async (doc: { recipientUserId: string }) => {
            notifiedUserId = doc.recipientUserId;
            return doc;
          },
        },
        AuditEvent: { create: async () => ({}) },
      },
    } as unknown as Connection;

    // Staff cannot resolve their own request
    await expect(
      resolveHrRequest(
        conn,
        makeActor({ id: "u-staff", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS" }),
        "corr-6a",
        "req-1",
        { status: "RESOLVED", resolutionNote: "Self close" }
      )
    ).rejects.toThrow("Maker-Checker violation");

    // HR Head resolves subordinate request -> triggers notification
    const updated = await resolveHrRequest(
      conn,
      makeActor({ id: "u-hr" }),
      "corr-6b",
      "req-1",
      { status: "RESOLVED", resolutionNote: "Updated in HRIS" }
    );
    expect(updated.status).toBe("RESOLVED");
    expect(notifiedUserId).toBe("u-staff");
  });

  test("getScopedHrAnalytics restricts payroll figures from L7 Staff while exposing to HR/Finance", async () => {
    const users = [
      { _id: "u-hr", name: "HR", email: "hr@x.com", tier: "DEPARTMENT_HEAD", hierarchyLevel: 4, department: "HR_ADMIN" },
      { _id: "u-staff", name: "Staff", email: "s@x.com", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS" },
    ];

    const conn = {
      models: {
        Policy: { find: () => ({ lean: async () => [] }) },
        User: {
          schema: { path: () => true },
          find: () => ({
            select: () => ({ lean: async () => users }),
            lean: async () => users,
          }),
        },
        EmployeeAssignment: {},
        HrmsEmployee: {
          find: () => ({
            select: () => ({ lean: async () => [{ userId: "u-staff" }, { userId: "u-hr" }] }),
            lean: async () => [
              { _id: "emp-1", userId: "u-staff", status: "ACTIVE", orgUnitId: null },
            ],
          }),
        },
        HrmsAttendance: {
          find: () => ({
            lean: async () => [
              { status: "PRESENT", lateMinutes: 0, overtimeMinutes: 60 },
            ],
          }),
        },
        HrmsLeaveApplication: { find: () => ({ lean: async () => [] }) },
        HrmsPayrollTrackV2: {
          find: () => ({
            sort: () => ({
              lean: async () => [
                {
                  payPeriod: new Date().toISOString().slice(0, 7),
                  totalEarningsPaise: 5000000,
                  netPayPaise: 4500000,
                },
              ],
            }),
          }),
        },
        OrgUnit: {
          schema: { path: (k: string) => k === "organizationName" },
          find: () => ({ select: () => ({ lean: async () => [] }) }),
        },
      },
    } as unknown as Connection;

    const staffView = await getScopedHrAnalytics(
      conn,
      makeActor({ id: "u-staff", tier: "STAFF", hierarchyLevel: 7, department: "OPERATIONS" }),
      {}
    );
    expect(staffView.payroll.canView).toBe(false);
    expect(staffView.payroll.currentMonthNet).toBe(null);

    const hrView = await getScopedHrAnalytics(conn, makeActor({ id: "u-hr" }), {});
    expect(hrView.payroll.canView).toBe(true);
    expect(hrView.payroll.currentMonthNet).toBe(45000);
    expect(hrView.attendance.presentRate).toBe(100);
  });
});

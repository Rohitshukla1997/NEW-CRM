import type { Connection } from "mongoose";
import type { z } from "zod";
import {
  getHRNotificationModel,
  getHRRequestModel,
  type HR_NOTIFICATION_CATEGORIES,
} from "@/models/hrms/HrOperations";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import { getHrmsAttendanceModel } from "@/models/hrms/Attendance";
import { getShiftAssignmentModel } from "@/models/hrms/ShiftRoster";
import {
  getHolidayModel,
  getLeaveApplicationModel,
} from "@/models/hrms/LeaveHoliday";
import {
  getPayrollTrackV2Model,
  getPayslipModel,
} from "@/models/hrms/Payroll";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getAuditEventModel } from "@/models/AuditEvent";
import {
  assertCanManageTarget,
  assertMakerChecker,
  resolveHrmsScope,
} from "@/lib/hrms/scope";
import { ensureUsersSyncedToHrmsEmployees } from "@/lib/hrms/repositories/employee.repo";
import { getOrInitLeaveBalances } from "@/lib/hrms/services/leave-holiday.service";
import type { SessionUser } from "@/types/auth.types";
import type {
  CreateHrRequestSchema,
  ResolveHrRequestSchema,
} from "@/lib/hrms/dto/phase6.dto";

export async function sendHrNotification(
  conn: Connection,
  input: {
    tenantId: string;
    recipientUserId: string;
    category: (typeof HR_NOTIFICATION_CATEGORIES)[number];
    title: string;
    message: string;
    linkUrl?: string;
    channel?: "IN_APP" | "EMAIL";
  }
) {
  const HRNotification = getHRNotificationModel(conn);
  return HRNotification.create({
    tenantId: input.tenantId,
    recipientUserId: input.recipientUserId,
    category: input.category,
    title: input.title,
    message: input.message,
    linkUrl: input.linkUrl ?? "/dashboard/hrms/self-service",
    channel: input.channel ?? "IN_APP",
    isRead: false,
  });
}

export async function getEmployeeSelfServiceWorkspace(
  conn: Connection,
  actor: SessionUser
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);

  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const ShiftAssignment = getShiftAssignmentModel(conn);
  const LeaveApplication = getLeaveApplicationModel(conn);
  const Holiday = getHolidayModel(conn);
  const Payslip = getPayslipModel(conn);
  const HRRequest = getHRRequestModel(conn);
  const HRNotification = getHRNotificationModel(conn);

  const profile = await HrmsEmployee.findOne({
    tenantId: actor.tenantId,
    userId: actor.id,
    isDeleted: false,
  }).lean();

  const today = new Date().toISOString().slice(0, 10);
  const year = new Date().getFullYear();

  const leaveBalances = profile
    ? await getOrInitLeaveBalances(conn, actor.tenantId, profile, year)
    : [];

  const [
    recentAttendance,
    upcomingShifts,
    leaveApplications,
    upcomingHolidays,
    payslips,
    hrRequests,
    unreadNotifications,
  ] = await Promise.all([
    HrmsAttendance.find({ tenantId: actor.tenantId, userId: actor.id })
      .sort({ attendanceDate: -1 })
      .limit(15)
      .lean(),
    ShiftAssignment.find({
      tenantId: actor.tenantId,
      userId: actor.id,
      assignmentDate: { $gte: today },
      status: { $ne: "CANCELLED" },
    })
      .sort({ assignmentDate: 1 })
      .limit(14)
      .lean(),
    LeaveApplication.find({ tenantId: actor.tenantId, userId: actor.id })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    Holiday.find({
      tenantId: actor.tenantId,
      status: "PUBLISHED",
      holidayDate: { $gte: today },
    })
      .sort({ holidayDate: 1 })
      .limit(8)
      .lean(),
    Payslip.find({ tenantId: actor.tenantId, userId: actor.id })
      .sort({ payPeriod: -1 })
      .limit(6)
      .lean(),
    HRRequest.find({ tenantId: actor.tenantId, userId: actor.id })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean(),
    HRNotification.countDocuments({
      tenantId: actor.tenantId,
      recipientUserId: actor.id,
      isRead: false,
    }),
  ]);

  return {
    profile,
    recentAttendance,
    upcomingShifts,
    leaveBalances,
    leaveApplications,
    upcomingHolidays,
    payslips,
    hrRequests,
    unreadNotifications,
  };
}

export async function submitHrRequest(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateHrRequestSchema>
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HRRequest = getHRRequestModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const profile = await HrmsEmployee.findOne({
    tenantId: actor.tenantId,
    userId: actor.id,
    isDeleted: false,
  }).lean();
  if (!profile) throw new Error("Employee profile not found");

  const reqDoc = await HRRequest.create({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    userId: actor.id,
    employeeId: profile.employeeId,
    fullName: profile.fullName,
    category: input.category,
    subject: input.subject,
    description: input.description,
    status: "OPEN",
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "HRRequest",
    resourceId: String(reqDoc._id),
    decision: "ALLOW",
    reason: `Submitted HR request (${input.category}): ${input.subject}`,
    correlationId,
  });

  return reqDoc;
}

export async function resolveHrRequest(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  requestId: string,
  input: z.infer<typeof ResolveHrRequestSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "HRRequest", "approve");
  const HRRequest = getHRRequestModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const reqDoc = await HRRequest.findOne({
    _id: requestId,
    tenantId: actor.tenantId,
  });
  if (!reqDoc) throw new Error("HR request not found");

  // Maker-Checker: employee cannot resolve their own HR request
  const mc = assertMakerChecker(actor.id, reqDoc.userId);
  if (!mc.ok) throw new Error(mc.reason);

  const check = assertCanManageTarget(scope, String(reqDoc.userId), false);
  if (!check.ok) throw new Error(check.reason);

  reqDoc.status = input.status;
  reqDoc.resolutionNote = input.resolutionNote ?? "";
  reqDoc.resolvedBy = actor.id as unknown as typeof reqDoc.resolvedBy;
  reqDoc.resolvedAt = new Date();
  await reqDoc.save();

  await Promise.all([
    sendHrNotification(conn, {
      tenantId: actor.tenantId,
      recipientUserId: String(reqDoc.userId),
      category: "REQUEST",
      title: `HR Request ${input.status}`,
      message: `${reqDoc.subject} — ${input.resolutionNote || "Updated by HR"}`,
      linkUrl: "/dashboard/hrms/self-service",
    }),
    AuditEvent.create({
      tenantId: actor.tenantId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: "update",
      resourceType: "HRRequest",
      resourceId: String(reqDoc._id),
      decision: "ALLOW",
      reason: `Marked HR request ${reqDoc.employeeId} as ${input.status}`,
      correlationId,
    }),
  ]);

  return reqDoc;
}

export async function getScopedHrAnalytics(
  conn: Connection,
  actor: SessionUser,
  params: { organizationName?: string; orgUnitId?: string }
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);
  const scope = await resolveHrmsScope(conn, actor, "Employee", "list");

  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const LeaveApplication = getLeaveApplicationModel(conn);
  const PayrollTrackV2 = getPayrollTrackV2Model(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const empFilter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
  };
  if (!scope.isUnrestricted) {
    empFilter.userId = { $in: Array.from(scope.visibleUserIds) };
  }
  if (params.organizationName && params.organizationName !== "ALL") {
    empFilter.organizationName = params.organizationName;
  }
  if (params.orgUnitId && params.orgUnitId !== "ALL") {
    empFilter.orgUnitId = params.orgUnitId;
  }

  const [employees, orgUnits] = await Promise.all([
    HrmsEmployee.find(empFilter).lean(),
    OrgUnit.find({ tenantId: actor.tenantId }).select("_id name").lean(),
  ]);

  const deptMap = new Map(orgUnits.map((o) => [String(o._id), o.name]));
  const profileIds = employees.map((e) => e._id);
  const currentMonth = new Date().toISOString().slice(0, 7);

  const [attendanceDocs, leaveDocs, payrollTracks] = await Promise.all([
    profileIds.length
      ? HrmsAttendance.find({
          tenantId: actor.tenantId,
          employeeProfileId: { $in: profileIds },
          attendanceDate: { $regex: `^${currentMonth}` },
        }).lean()
      : [],
    profileIds.length
      ? LeaveApplication.find({
          tenantId: actor.tenantId,
          employeeProfileId: { $in: profileIds },
        }).lean()
      : [],
    scope.canViewCompensation && profileIds.length
      ? PayrollTrackV2.find({
          tenantId: actor.tenantId,
          employeeProfileId: { $in: profileIds },
        })
          .sort({ payPeriod: 1 })
          .lean()
      : [],
  ]);

  const trendByMonth = new Map<
    string,
    { payPeriod: string; totalGross: number; totalNet: number; employeeCount: number }
  >();
  for (const t of payrollTracks) {
    const m = trendByMonth.get(t.payPeriod) ?? {
      payPeriod: t.payPeriod,
      totalGross: 0,
      totalNet: 0,
      employeeCount: 0,
    };
    m.totalGross += Math.round(t.totalEarningsPaise / 100);
    m.totalNet += Math.round(t.netPayPaise / 100);
    m.employeeCount++;
    trendByMonth.set(t.payPeriod, m);
  }
  const currentMonthNet =
    trendByMonth.get(currentMonth)?.totalNet ?? 0;

  // Headcount analytics
  const activeCount = employees.filter((e) => e.status === "ACTIVE").length;
  const probationCount = employees.filter((e) => e.status === "PROBATION").length;
  const exitedCount = employees.filter((e) => e.status === "EXITED").length;
  const turnoverRate =
    employees.length > 0
      ? Number(((exitedCount / employees.length) * 100).toFixed(1))
      : 0;

  const deptHeadcount = new Map<string, number>();
  for (const e of employees) {
    const d = e.orgUnitId ? deptMap.get(String(e.orgUnitId)) ?? "Unassigned" : "Unassigned";
    deptHeadcount.set(d, (deptHeadcount.get(d) ?? 0) + 1);
  }

  // Attendance analytics
  const attTotal = attendanceDocs.length;
  const attPresent = attendanceDocs.filter(
    (a) => a.status === "PRESENT" || a.status === "WFH" || a.status === "LATE"
  ).length;
  const attAbsent = attendanceDocs.filter((a) => a.status === "ABSENT").length;
  const attLate = attendanceDocs.filter(
    (a) => a.status === "LATE" || (a.lateMinutes ?? 0) > 0
  ).length;
  const attOvertimeHours = Number(
    (
      attendanceDocs.reduce((s, a) => s + (a.overtimeMinutes ?? 0), 0) / 60
    ).toFixed(1)
  );

  // Leave analytics
  const leaveByType = new Map<string, number>();
  let pendingLeaves = 0;
  for (const l of leaveDocs) {
    if (l.status === "PENDING") pendingLeaves++;
    if (l.status === "APPROVED") {
      leaveByType.set(
        l.leaveTypeCode,
        (leaveByType.get(l.leaveTypeCode) ?? 0) + l.totalDays
      );
    }
  }

  return {
    month: currentMonth,
    headcount: {
      total: employees.length,
      active: activeCount,
      probation: probationCount,
      exited: exitedCount,
      turnoverRate,
      byDepartment: Array.from(deptHeadcount.entries()).map(([label, value]) => ({
        label,
        value,
      })),
    },
    attendance: {
      totalRecords: attTotal,
      presentRate: attTotal > 0 ? Number(((attPresent / attTotal) * 100).toFixed(1)) : 0,
      absenteeismRate: attTotal > 0 ? Number(((attAbsent / attTotal) * 100).toFixed(1)) : 0,
      lateCount: attLate,
      overtimeHours: attOvertimeHours,
    },
    leaves: {
      pendingCount: pendingLeaves,
      utilizationByType: Array.from(leaveByType.entries()).map(([label, value]) => ({
        label,
        value,
      })),
    },
    payroll: scope.canViewCompensation
      ? {
          canView: true,
          monthlyTrend: Array.from(trendByMonth.values()),
          currentMonthNet,
        }
      : {
          canView: false,
          monthlyTrend: [],
          currentMonthNet: null,
        },
  };
}

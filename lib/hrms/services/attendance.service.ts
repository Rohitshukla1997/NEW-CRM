import type { Connection } from "mongoose";
import {
  getAttendanceCorrectionModel,
  getAttendancePolicyModel,
  getHrmsAttendanceModel,
  getMonthlyAttendanceTrackerModel,
  type AttendanceSource,
  type AttendanceStatus,
  type IAttendancePolicy,
} from "@/models/hrms/Attendance";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import { getAuditEventModel } from "@/models/AuditEvent";
import {
  assertCanManageTarget,
  assertMakerChecker,
  resolveHrmsScope,
} from "@/lib/hrms/scope";
import { ensureUsersSyncedToHrmsEmployees } from "@/lib/hrms/repositories/employee.repo";
import type { SessionUser } from "@/types/auth.types";
import type { z } from "zod";
import type {
  AssignRosterPolicySchema,
  BulkAttendanceSchema,
  CreateAttendancePolicySchema,
  CreateCorrectionSchema,
  CsvAttendanceImportSchema,
  ManualAttendanceMarkSchema,
  MarkAttendanceSchema,
  ReviewCorrectionSchema,
  ToggleAttendanceSchema,
} from "@/lib/hrms/dto/attendance.dto";
import { getUserModel } from "@/models/User";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getHolidayModel, getLeaveApplicationModel } from "@/models/hrms/LeaveHoliday";

function parseTimeToMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [hh, mm] = hhmm.split(":").map(Number);
  if (hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Pure calculation helper for working hours, late arrival, early departure, and overtime.
 */
export function calculateAttendanceMetrics(input: {
  scheduledCheckIn?: string;
  scheduledCheckOut?: string;
  actualCheckIn?: string;
  actualCheckOut?: string;
  breakMinutes?: number;
  graceMinutes?: number;
  isOvertimeEnabled?: boolean;
  otThresholdMinutes?: number;
}): {
  totalWorkingMinutes: number;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  overtimeMinutes: number;
} {
  const schedIn = parseTimeToMinutes(input.scheduledCheckIn || "09:30") ?? 570;
  const schedOut = parseTimeToMinutes(input.scheduledCheckOut || "18:30") ?? 1110;
  const actIn = parseTimeToMinutes(input.actualCheckIn);
  const actOut = parseTimeToMinutes(input.actualCheckOut);
  const breakMin = Math.max(0, input.breakMinutes ?? 60);
  const grace = Math.max(0, input.graceMinutes ?? 10);
  const otEnabled = input.isOvertimeEnabled ?? true;
  const otThreshold = Math.max(0, input.otThresholdMinutes ?? 0);

  if (actIn === null || actOut === null) {
    return {
      totalWorkingMinutes: 0,
      lateMinutes: actIn !== null && actIn > schedIn + grace ? actIn - schedIn : 0,
      earlyDepartureMinutes: 0,
      overtimeMinutes: 0,
    };
  }

  let rawDuration = actOut - actIn;
  if (rawDuration < 0) {
    // Overnight shift wrap
    rawDuration += 24 * 60;
  }
  const totalWorkingMinutes = Math.max(0, rawDuration - (rawDuration > 240 ? breakMin : 0));

  let schedDuration = schedOut - schedIn;
  if (schedDuration < 0) schedDuration += 24 * 60;
  const expectedWorkingMinutes = Math.max(0, schedDuration - breakMin);

  const lateMinutes = actIn > schedIn + grace ? actIn - schedIn : 0;
  const earlyDepartureMinutes = actOut < schedOut ? schedOut - actOut : 0;
  const rawOvertime = Math.max(0, totalWorkingMinutes - expectedWorkingMinutes);
  const overtimeMinutes =
    otEnabled && rawOvertime >= otThreshold ? rawOvertime : 0;

  return {
    totalWorkingMinutes,
    lateMinutes,
    earlyDepartureMinutes,
    overtimeMinutes,
  };
}

export async function listScopedAttendance(
  conn: Connection,
  actor: SessionUser,
  params: {
    page: number;
    limit: number;
    search: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    organizationName?: string;
    orgUnitId?: string;
    sort?: string;
    order?: "asc" | "desc";
  }
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "list");
  const HrmsAttendance = getHrmsAttendanceModel(conn);

  const filter: Record<string, unknown> = {
    tenantId: actor.tenantId,
  };

  if (!scope.isUnrestricted) {
    filter.userId = { $in: Array.from(scope.visibleUserIds) };
  }
  if (params.date) {
    filter.attendanceDate = params.date;
  } else if (params.startDate || params.endDate) {
    const range: Record<string, string> = {};
    if (params.startDate) range.$gte = params.startDate;
    if (params.endDate) range.$lte = params.endDate;
    filter.attendanceDate = range;
  }
  if (params.status && params.status !== "ALL") {
    filter.status = params.status;
  }
  if (params.organizationName && params.organizationName !== "ALL") {
    filter.organizationName = params.organizationName;
  }
  if (params.orgUnitId && params.orgUnitId !== "ALL") {
    filter.orgUnitId = params.orgUnitId;
  }
  if (params.search) {
    filter.$or = [
      { fullName: { $regex: params.search, $options: "i" } },
      { employeeId: { $regex: params.search, $options: "i" } },
      { organizationName: { $regex: params.search, $options: "i" } },
    ];
  }

  const allowedSort = new Set([
    "attendanceDate",
    "employeeId",
    "fullName",
    "status",
    "totalWorkingMinutes",
    "lateMinutes",
  ]);
  const sortField =
    params.sort && allowedSort.has(params.sort) ? params.sort : "attendanceDate";
  const sortDir = params.order === "asc" ? 1 : -1;

  const [records, total, allStatuses] = await Promise.all([
    HrmsAttendance.find(filter)
      .sort({ [sortField]: sortDir, employeeId: 1 })
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .lean(),
    HrmsAttendance.countDocuments(filter),
    HrmsAttendance.find(filter).select("status").lean(),
  ]);

  const summary: Record<string, number> = {};
  for (const s of allStatuses) {
    const key = String(s.status);
    summary[key] = (summary[key] ?? 0) + 1;
  }

  return {
    records,
    total,
    page: params.page,
    limit: params.limit,
    pageCount: Math.max(1, Math.ceil(total / params.limit)),
    summary,
  };
}

export async function markSingleAttendance(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof MarkAttendanceSchema>,
  source: AttendanceSource = "MANUAL"
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "update");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const profile = await HrmsEmployee.findOne({
    _id: input.employeeProfileId,
    tenantId: actor.tenantId,
    isDeleted: false,
  }).lean();

  if (!profile) {
    throw new Error("Employee profile not found");
  }

  // Self-modification block + hierarchical scope check
  const check = assertCanManageTarget(scope, String(profile.userId), false);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const existing = await HrmsAttendance.findOne({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    attendanceDate: input.attendanceDate,
  });

  if (existing?.isLocked) {
    throw new Error("Forbidden: attendance record is locked after payroll processing");
  }

  const activePolicy = await resolveEffectivePolicyForDate(
    conn,
    actor.tenantId,
    profile,
    input.attendanceDate
  );

  const scheduledCheckIn = activePolicy?.checkInTime ?? input.scheduledCheckIn ?? "09:30";
  const scheduledCheckOut = activePolicy?.checkOutTime ?? input.scheduledCheckOut ?? "18:30";
  const breakMinutes = activePolicy?.breakMinutes ?? input.breakMinutes ?? 60;
  const graceMinutes = activePolicy?.maxLateInMinutes ?? 10;

  const metrics = calculateAttendanceMetrics({
    scheduledCheckIn,
    scheduledCheckOut,
    actualCheckIn: input.actualCheckIn,
    actualCheckOut: input.actualCheckOut,
    breakMinutes,
    graceMinutes,
    isOvertimeEnabled: activePolicy?.isOvertimeEnabled ?? true,
    otThresholdMinutes: activePolicy?.otThresholdMinutes ?? 60,
  });

  const historyEntry = {
    previousStatus: existing?.status ?? "",
    newStatus: input.status,
    previousCheckIn: existing?.actualCheckIn ?? "",
    newCheckIn: input.actualCheckIn ?? "",
    previousCheckOut: existing?.actualCheckOut ?? "",
    newCheckOut: input.actualCheckOut ?? "",
    reason: input.correctionReason || "Manual attendance mark",
    changedBy: actor.id,
    changedAt: new Date(),
  };

  const doc = await HrmsAttendance.findOneAndUpdate(
    {
      tenantId: actor.tenantId,
      employeeProfileId: profile._id,
      attendanceDate: input.attendanceDate,
    },
    {
      $set: {
        userId: profile.userId,
        employeeId: profile.employeeId,
        fullName: profile.fullName,
        organizationName: profile.organizationName ?? "",
        orgUnitId: profile.orgUnitId ?? null,
        shiftId: activePolicy?._id ?? null,
        scheduledCheckIn,
        scheduledCheckOut,
        actualCheckIn: input.actualCheckIn ?? "",
        actualCheckOut: input.actualCheckOut ?? "",
        breakMinutes,
        ...metrics,
        status: input.status,
        source,
        markedBy: actor.id,
        correctionReason: input.correctionReason ?? "",
      },
      $push: { history: historyEntry },
    },
    { upsert: true, new: true }
  ).lean();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Attendance",
    resourceId: String(doc?._id ?? ""),
    decision: "ALLOW",
    reason: `Marked ${profile.employeeId} as ${input.status} on ${input.attendanceDate}`,
    correlationId,
  });

  return doc;
}

export async function bulkMarkAttendance(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof BulkAttendanceSchema>
) {
  const results: { employeeProfileId: string; ok: boolean; error?: string }[] = [];
  for (const profileId of input.employeeProfileIds) {
    try {
      await markSingleAttendance(
        conn,
        actor,
        correlationId,
        {
          employeeProfileId: profileId,
          attendanceDate: input.attendanceDate,
          status: input.status,
          scheduledCheckIn: "09:30",
          scheduledCheckOut: "18:30",
          actualCheckIn: input.actualCheckIn ?? "09:30",
          actualCheckOut: input.actualCheckOut ?? "18:30",
          breakMinutes: 60,
          correctionReason: input.reason ?? "Bulk attendance mark",
        },
        "BULK"
      );
      results.push({ employeeProfileId: profileId, ok: true });
    } catch (err) {
      results.push({
        employeeProfileId: profileId,
        ok: false,
        error: err instanceof Error ? err.message : "Failed",
      });
    }
  }
  return results;
}

export async function importAttendanceRows(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CsvAttendanceImportSchema>
) {
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const empCodes = Array.from(new Set(input.rows.map((r) => r.employeeId.toUpperCase())));
  const profiles = await HrmsEmployee.find({
    tenantId: actor.tenantId,
    employeeId: { $in: empCodes },
    isDeleted: false,
  })
    .select("_id employeeId")
    .lean();

  const profileByCode = new Map(profiles.map((p) => [p.employeeId, String(p._id)]));
  const results: { employeeId: string; attendanceDate: string; ok: boolean; error?: string }[] = [];

  for (const row of input.rows) {
    const profileId = profileByCode.get(row.employeeId.toUpperCase());
    if (!profileId) {
      results.push({
        employeeId: row.employeeId,
        attendanceDate: row.attendanceDate,
        ok: false,
        error: "Employee ID not found",
      });
      continue;
    }
    try {
      await markSingleAttendance(
        conn,
        actor,
        correlationId,
        {
          employeeProfileId: profileId,
          attendanceDate: row.attendanceDate,
          status: row.status,
          scheduledCheckIn: "09:30",
          scheduledCheckOut: "18:30",
          actualCheckIn: row.actualCheckIn ?? "",
          actualCheckOut: row.actualCheckOut ?? "",
          breakMinutes: 60,
          correctionReason: row.reason ?? "CSV import",
        },
        "CSV_IMPORT"
      );
      results.push({ employeeId: row.employeeId, attendanceDate: row.attendanceDate, ok: true });
    } catch (err) {
      results.push({
        employeeId: row.employeeId,
        attendanceDate: row.attendanceDate,
        ok: false,
        error: err instanceof Error ? err.message : "Import error",
      });
    }
  }

  return results;
}

export async function submitAttendanceCorrection(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateCorrectionSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "read");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AttendanceCorrection = getAttendanceCorrectionModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const profile = input.employeeProfileId
    ? await HrmsEmployee.findOne({
        _id: input.employeeProfileId,
        tenantId: actor.tenantId,
        isDeleted: false,
      }).lean()
    : await HrmsEmployee.findOne({
        userId: actor.id,
        tenantId: actor.tenantId,
        isDeleted: false,
      }).lean();

  if (!profile) {
    throw new Error("Employee profile not found");
  }

  const check = assertCanManageTarget(scope, String(profile.userId), true);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const existingAttendance = await HrmsAttendance.findOne({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    attendanceDate: input.attendanceDate,
  }).lean();

  if (existingAttendance?.isLocked) {
    throw new Error("Attendance is locked for payroll and cannot be corrected");
  }

  const correction = await AttendanceCorrection.create({
    tenantId: actor.tenantId,
    attendanceId: existingAttendance?._id ?? null,
    employeeProfileId: profile._id,
    userId: profile.userId,
    employeeId: profile.employeeId,
    fullName: profile.fullName,
    organizationName: profile.organizationName ?? "",
    orgUnitId: profile.orgUnitId ?? null,
    attendanceDate: input.attendanceDate,
    requestedStatus: input.requestedStatus,
    requestedCheckIn: input.requestedCheckIn ?? "",
    requestedCheckOut: input.requestedCheckOut ?? "",
    reason: input.reason,
    status: "PENDING",
    requestedBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "AttendanceCorrection",
    resourceId: String(correction._id),
    decision: "ALLOW",
    reason: `Submitted attendance correction for ${profile.employeeId} (${input.attendanceDate})`,
    correlationId,
  });

  return correction;
}

export async function reviewAttendanceCorrection(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  correctionId: string,
  input: z.infer<typeof ReviewCorrectionSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "approve");
  const AttendanceCorrection = getAttendanceCorrectionModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const correction = await AttendanceCorrection.findOne({
    _id: correctionId,
    tenantId: actor.tenantId,
  });

  if (!correction) {
    throw new Error("Correction request not found");
  }

  if (correction.status !== "PENDING") {
    throw new Error("Correction request has already been reviewed");
  }

  // Maker-Checker guard: cannot approve/reject own correction request
  const mc = assertMakerChecker(actor.id, correction.requestedBy);
  if (!mc.ok) {
    throw new Error(mc.reason);
  }

  // Cannot approve own attendance record either
  const targetCheck = assertCanManageTarget(scope, String(correction.userId), false);
  if (!targetCheck.ok) {
    throw new Error(targetCheck.reason);
  }

  if (input.decision === "APPROVED") {
    const existingAtt = await HrmsAttendance.findOne({
      tenantId: actor.tenantId,
      employeeProfileId: correction.employeeProfileId,
      attendanceDate: correction.attendanceDate,
    });
    if (existingAtt?.isLocked) {
      throw new Error("Attendance is locked after payroll processing");
    }

    const metrics = calculateAttendanceMetrics({
      scheduledCheckIn: existingAtt?.scheduledCheckIn ?? "09:30",
      scheduledCheckOut: existingAtt?.scheduledCheckOut ?? "18:30",
      actualCheckIn: correction.requestedCheckIn,
      actualCheckOut: correction.requestedCheckOut,
      breakMinutes: existingAtt?.breakMinutes ?? 60,
    });

    await HrmsAttendance.findOneAndUpdate(
      {
        tenantId: actor.tenantId,
        employeeProfileId: correction.employeeProfileId,
        attendanceDate: correction.attendanceDate,
      },
      {
        $set: {
          userId: correction.userId,
          employeeId: correction.employeeId,
          fullName: correction.fullName,
          organizationName: correction.organizationName ?? "",
          orgUnitId: correction.orgUnitId ?? null,
          actualCheckIn: correction.requestedCheckIn,
          actualCheckOut: correction.requestedCheckOut,
          ...metrics,
          status: correction.requestedStatus as AttendanceStatus,
          approvedBy: actor.id,
          correctionReason: correction.reason,
          source: "MANUAL",
        },
        $push: {
          history: {
            previousStatus: existingAtt?.status ?? "",
            newStatus: correction.requestedStatus,
            previousCheckIn: existingAtt?.actualCheckIn ?? "",
            newCheckIn: correction.requestedCheckIn,
            previousCheckOut: existingAtt?.actualCheckOut ?? "",
            newCheckOut: correction.requestedCheckOut,
            reason: `Correction approved: ${correction.reason}`,
            changedBy: actor.id,
            changedAt: new Date(),
          },
        },
      },
      { upsert: true }
    );
  }

  correction.status = input.decision;
  correction.reviewedBy = actor.id as unknown as typeof correction.reviewedBy;
  correction.reviewComment = input.reviewComment ?? "";
  correction.reviewedAt = new Date();
  await correction.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "approve",
    resourceType: "AttendanceCorrection",
    resourceId: String(correction._id),
    decision: "ALLOW",
    reason: `${input.decision} correction for ${correction.employeeId} (${correction.attendanceDate})`,
    correlationId,
  });

  return correction;
}

export function getNowIST(now = new Date()): { date: string; time: string } {
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return {
    date: dateFmt.format(now),
    time: timeFmt.format(now),
  };
}

export async function listUnmarkedEmployeesForDate(
  conn: Connection,
  actor: SessionUser,
  params: {
    date?: string;
    page: number;
    limit: number;
    search: string;
    organizationName?: string;
    orgUnitId?: string;
    tier?: string;
  }
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "list");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const targetDate = params.date || getNowIST().date;

  const markedRows = await HrmsAttendance.find({
    tenantId: actor.tenantId,
    attendanceDate: targetDate,
  })
    .select("employeeProfileId")
    .lean();

  const markedProfileIds = new Set(markedRows.map((m) => String(m.employeeProfileId)));

  const empFilter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
    status: { $ne: "EXITED" },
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
  if (params.search) {
    empFilter.$or = [
      { fullName: { $regex: params.search, $options: "i" } },
      { employeeId: { $regex: params.search, $options: "i" } },
      { designation: { $regex: params.search, $options: "i" } },
    ];
  }

  const [allScopedEmployees, users, orgUnits] = await Promise.all([
    HrmsEmployee.find(empFilter).sort({ employeeId: 1 }).lean(),
    User.find({ tenantId: actor.tenantId })
      .select("_id tier hierarchyLevel")
      .lean(),
    OrgUnit.find({ tenantId: actor.tenantId }).select("_id name").lean(),
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const deptMap = new Map(orgUnits.map((o) => [String(o._id), o.name]));

  const unmarkedAll = allScopedEmployees
    .filter((e) => !markedProfileIds.has(String(e._id)))
    .map((e) => {
      const u = userMap.get(String(e.userId));
      return {
        _id: String(e._id),
        userId: String(e.userId),
        employeeId: e.employeeId,
        fullName: e.fullName,
        email: e.email,
        designation: e.designation,
        organizationName: e.organizationName ?? "",
        orgUnitId: e.orgUnitId ? String(e.orgUnitId) : null,
        departmentName: e.orgUnitId ? deptMap.get(String(e.orgUnitId)) ?? "" : "",
        tier: u?.tier ?? "STAFF",
        hierarchyLevel: u?.hierarchyLevel ?? 7,
      };
    });

  const selfUnmarkedProfile =
    unmarkedAll.find((e) => e.userId === actor.id) ?? null;

  const filtered = unmarkedAll.filter((e) => {
    if (params.tier && params.tier !== "ALL" && e.tier !== params.tier) {
      return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  const paged = filtered.slice(start, start + params.limit);

  return {
    date: targetDate,
    selfUnmarkedProfile,
    unmarkedEmployees: paged,
    total,
    page: params.page,
    limit: params.limit,
    pageCount: Math.max(1, Math.ceil(total / params.limit)),
  };
}

export async function markManualAttendance(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof ManualAttendanceMarkSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "update");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const Holiday = getHolidayModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const ist = getNowIST();
  const attendanceDate = input.attendanceDate || ist.date;

  const profile = await HrmsEmployee.findOne({
    _id: input.employeeProfileId,
    tenantId: actor.tenantId,
    isDeleted: false,
  }).lean();
  if (!profile) {
    throw new Error("Employee profile not found");
  }

  const isSelf = String(profile.userId) === actor.id;
  if (isSelf) {
    if (input.status === "ABSENT") {
      throw new Error("Forbidden: cannot mark yourself absent");
    }
    if (!input.withSelfie || !input.profileImgUrl) {
      throw new Error("Selfie capture is mandatory for self-attendance");
    }
  } else {
    const check = assertCanManageTarget(scope, String(profile.userId), false);
    if (!check.ok) {
      throw new Error(check.reason);
    }
  }

  const existing = await HrmsAttendance.findOne({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    attendanceDate,
  }).lean();

  if (existing?.isLocked) {
    throw new Error("Forbidden: attendance record is locked after payroll processing");
  }
  if (
    existing &&
    ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "WFH", "HOLIDAY_WORKING"].includes(
      existing.status
    )
  ) {
    throw new Error(
      `Attendance already marked as ${existing.status} for ${profile.employeeId} on ${attendanceDate}`
    );
  }

  const holiday = await Holiday.findOne({
    tenantId: actor.tenantId,
    holidayDate: attendanceDate,
    status: "PUBLISHED",
  }).lean();

  const attendancePolicy = await resolveEffectivePolicyForDate(
    conn,
    actor.tenantId,
    profile,
    attendanceDate
  );

  if (!attendancePolicy) {
    throw new Error(
      `No Attendance Policy or Roster Shift configured for ${
        profile.organizationName || "this employee's Organisation/Department"
      }. Please create an Attendance Policy or assign one in Employee Roster first.`
    );
  }

  const scheduledCheckIn = attendancePolicy.checkInTime;
  const scheduledCheckOut = attendancePolicy.checkOutTime;
  const breakMinutes = attendancePolicy.breakMinutes;
  const graceMinutes = attendancePolicy.maxLateInMinutes;

  let finalStatus: AttendanceStatus = input.status;
  let actualCheckIn = "";
  let lateMinutes = 0;
  let isLateIn = false;
  let isHalfDay = input.status === "HALF_DAY";

  if (input.status !== "ABSENT") {
    actualCheckIn = ist.time;
    const isFlexible = attendancePolicy.policyType === "FLEXIBLE";
    if (!isFlexible) {
      const metrics = calculateAttendanceMetrics({
        scheduledCheckIn,
        scheduledCheckOut,
        actualCheckIn,
        actualCheckOut: "",
        breakMinutes,
        graceMinutes,
      });
      lateMinutes = metrics.lateMinutes;

      if (
        attendancePolicy.absentAfterMinutes > 0 &&
        lateMinutes >= attendancePolicy.absentAfterMinutes
      ) {
        isLateIn = true;
        isHalfDay = false;
        finalStatus = "ABSENT";
      } else if (
        attendancePolicy.halfDayAfterMinutes > 0 &&
        lateMinutes >= attendancePolicy.halfDayAfterMinutes
      ) {
        isLateIn = true;
        isHalfDay = true;
        finalStatus = "HALF_DAY";
      } else if (lateMinutes > 0) {
        isLateIn = true;
        if (finalStatus === "PRESENT") finalStatus = "LATE";
      }
    }

    if (holiday && (finalStatus === "PRESENT" || finalStatus === "LATE")) {
      finalStatus = "HOLIDAY_WORKING";
    }
  }

  const doc = await HrmsAttendance.findOneAndUpdate(
    {
      tenantId: actor.tenantId,
      employeeProfileId: profile._id,
      attendanceDate,
    },
    {
      $set: {
        userId: profile.userId,
        employeeId: profile.employeeId,
        fullName: profile.fullName,
        organizationName: profile.organizationName ?? "",
        orgUnitId: profile.orgUnitId ?? null,
        shiftId: attendancePolicy._id,
        scheduledCheckIn,
        scheduledCheckOut,
        actualCheckIn,
        breakMinutes,
        lateMinutes,
        status: finalStatus,
        source: isSelf ? "SELF_CHECKIN" : "MANUAL",
        markedBy: actor.id,
        correctionReason: input.reason || "Manual attendance",
        profileImgUrl: input.withSelfie ? input.profileImgUrl : "",
        startLat: input.startLat ?? null,
        startLong: input.startLong ?? null,
        locationAddress: input.locationAddress ?? "",
        isLateIn,
        isHalfDay,
        attendanceByAdmin: !isSelf,
      },
      $push: {
        history: {
          previousStatus: existing?.status ?? "",
          newStatus: finalStatus,
          previousCheckIn: existing?.actualCheckIn ?? "",
          newCheckIn: actualCheckIn,
          previousCheckOut: existing?.actualCheckOut ?? "",
          newCheckOut: "",
          reason: input.reason || (input.withSelfie ? "Selfie GPS check-in" : "Manual mark"),
          changedBy: actor.id,
          changedAt: new Date(),
        },
      },
    },
    { upsert: true, new: true }
  ).lean();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Attendance",
    resourceId: String(doc?._id ?? ""),
    decision: "ALLOW",
    reason: `Manual mark ${profile.employeeId} as ${finalStatus} on ${attendanceDate}${
      input.withSelfie ? " (with selfie)" : ""
    }`,
    correlationId,
  });

  return doc;
}

export async function toggleOrCheckoutAttendance(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  attendanceId: string,
  input: z.infer<typeof ToggleAttendanceSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "update");
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const existing = await HrmsAttendance.findOne({
    _id: attendanceId,
    tenantId: actor.tenantId,
  });
  if (!existing) {
    throw new Error("Attendance record not found");
  }
  if (existing.isLocked) {
    throw new Error("Forbidden: attendance record is locked after payroll processing");
  }

  const isStatusChange =
    input.status !== undefined && input.status !== existing.status;

  // Status toggle cannot be performed by an employee on their own record
  const check = assertCanManageTarget(
    scope,
    String(existing.userId),
    !isStatusChange
  );
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const prevStatus = existing.status;
  const prevOut = existing.actualCheckOut;

  if (input.status) {
    existing.status = input.status;
    existing.isLateIn = input.status === "LATE";
    existing.isHalfDay = input.status === "HALF_DAY";
  }

  if (input.actualCheckOut !== undefined) {
    existing.actualCheckOut = input.actualCheckOut;
  }
  if (input.endLat !== undefined) existing.endLat = input.endLat;
  if (input.endLong !== undefined) existing.endLong = input.endLong;
  if (input.checkOutLocationAddress !== undefined) {
    existing.checkOutLocationAddress = input.checkOutLocationAddress;
  }

  const metrics = calculateAttendanceMetrics({
    scheduledCheckIn: existing.scheduledCheckIn,
    scheduledCheckOut: existing.scheduledCheckOut,
    actualCheckIn: existing.actualCheckIn,
    actualCheckOut: existing.actualCheckOut,
    breakMinutes: existing.breakMinutes,
  });
  existing.totalWorkingMinutes = metrics.totalWorkingMinutes;
  existing.lateMinutes = metrics.lateMinutes;
  existing.earlyDepartureMinutes = metrics.earlyDepartureMinutes;
  existing.overtimeMinutes = metrics.overtimeMinutes;
  existing.correctionReason = input.reason ?? existing.correctionReason;

  existing.history.push({
    previousStatus: prevStatus,
    newStatus: existing.status,
    previousCheckIn: existing.actualCheckIn,
    newCheckIn: existing.actualCheckIn,
    previousCheckOut: prevOut,
    newCheckOut: existing.actualCheckOut,
    reason: input.reason || "Attendance updated",
    changedBy: actor.id as unknown as typeof existing.userId,
    changedAt: new Date(),
  });

  await existing.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Attendance",
    resourceId: String(existing._id),
    decision: "ALLOW",
    reason: `Updated ${existing.employeeId} (${existing.attendanceDate}): ${prevStatus} -> ${existing.status}`,
    correlationId,
  });

  return existing;
}

export async function runAutoAbsentForDate(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  targetDate?: string
) {
  const dateStr = targetDate || getNowIST().date;
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const Holiday = getHolidayModel(conn);
  const LeaveApplication = getLeaveApplicationModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const [employees, existingAtt, holidays, approvedLeaves] = await Promise.all([
    HrmsEmployee.find({
      tenantId: actor.tenantId,
      isDeleted: false,
      status: { $ne: "EXITED" },
    }).lean(),
    HrmsAttendance.find({
      tenantId: actor.tenantId,
      attendanceDate: dateStr,
    })
      .select("employeeProfileId")
      .lean(),
    Holiday.find({
      tenantId: actor.tenantId,
      holidayDate: dateStr,
      status: "PUBLISHED",
    }).lean(),
    LeaveApplication.find({
      tenantId: actor.tenantId,
      status: "APPROVED",
      startDate: { $lte: dateStr },
      endDate: { $gte: dateStr },
    }).lean(),
  ]);

  const markedSet = new Set(existingAtt.map((a) => String(a.employeeProfileId)));
  const leaveByEmp = new Map(
    approvedLeaves.map((l) => [String(l.employeeProfileId), l])
  );
  const tenantHoliday = holidays.find((h) => h.scopeType === "TENANT");

  let markedAbsent = 0;
  let markedHoliday = 0;
  let markedLeave = 0;

  for (const emp of employees) {
    const empId = String(emp._id);
    if (markedSet.has(empId)) continue;

    const matchingHoliday =
      tenantHoliday ||
      holidays.find(
        (h) =>
          (h.scopeType === "ORGANIZATION" &&
            h.organizationName === emp.organizationName) ||
          (h.scopeType === "DEPARTMENT" &&
            String(h.orgUnitId) === String(emp.orgUnitId))
      );

    const leave = leaveByEmp.get(empId);

    let status: AttendanceStatus = "ABSENT";
    let reason = "Auto-absent end-of-day";
    if (matchingHoliday) {
      status = "HOLIDAY";
      reason = `Holiday: ${matchingHoliday.name}`;
      markedHoliday++;
    } else if (leave) {
      status = leave.isHalfDay ? "HALF_DAY" : "ON_LEAVE";
      reason = `Approved ${leave.leaveTypeCode}`;
      markedLeave++;
    } else {
      markedAbsent++;
    }

    await HrmsAttendance.create({
      tenantId: actor.tenantId,
      employeeProfileId: emp._id,
      userId: emp.userId,
      employeeId: emp.employeeId,
      fullName: emp.fullName,
      organizationName: emp.organizationName ?? "",
      orgUnitId: emp.orgUnitId ?? null,
      attendanceDate: dateStr,
      status,
      source: "MANUAL",
      markedBy: actor.id,
      correctionReason: reason,
      isLateIn: false,
      isHalfDay: status === "HALF_DAY",
      attendanceByAdmin: true,
    });
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "Attendance",
    resourceId: dateStr,
    decision: "ALLOW",
    reason: `Auto-absent job (${dateStr}): ${markedAbsent} absent, ${markedLeave} leave, ${markedHoliday} holiday`,
    correlationId,
  });

  return { date: dateStr, markedAbsent, markedLeave, markedHoliday };
}

export function pickAttendancePolicy(
  policies: IAttendancePolicy[],
  profile: { orgUnitId?: unknown; organizationName?: string }
): IAttendancePolicy | null {
  const active = policies.filter((p) => p.isActive);
  const deptMatch = active.find(
    (p) =>
      p.scopeLevel === "DEPARTMENT" &&
      p.orgUnitId &&
      profile.orgUnitId &&
      String(p.orgUnitId) === String(profile.orgUnitId)
  );
  if (deptMatch) return deptMatch;

  const orgMatch = active.find(
    (p) =>
      p.scopeLevel === "ORGANIZATION" &&
      p.organizationName &&
      profile.organizationName &&
      p.organizationName === profile.organizationName
  );
  if (orgMatch) return orgMatch;

  return active.find((p) => p.scopeLevel === "TENANT_DEFAULT") ?? null;
}

export async function resolveEffectiveAttendancePolicy(
  conn: Connection,
  tenantId: string,
  profile: { orgUnitId?: unknown; organizationName?: string }
): Promise<IAttendancePolicy | null> {
  const AttendancePolicy = getAttendancePolicyModel(conn);
  const policies = await AttendancePolicy.find({
    tenantId,
    isActive: true,
  })
    .sort({ updatedAt: -1 })
    .lean();
  return pickAttendancePolicy(policies, profile);
}

/**
 * Resolves the effective AttendancePolicyV2 for an employee on a target date:
 * 1. Checks immutable employee.shiftHistory where effectiveFrom <= targetDate <= effectiveTo
 * 2. Falls back to Department > Organisation > Tenant Default AttendancePolicy
 */
export async function resolveEffectivePolicyForDate(
  conn: Connection,
  tenantId: string,
  profile: {
    orgUnitId?: unknown;
    organizationName?: string;
    shiftHistory?: {
      attendancePolicyId?: unknown;
      effectiveFrom: string;
      effectiveTo?: string | null;
    }[];
  },
  targetDate: string
): Promise<IAttendancePolicy | null> {
  const AttendancePolicy = getAttendancePolicyModel(conn);
  const history = profile.shiftHistory ?? [];
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (
      entry.attendancePolicyId &&
      entry.effectiveFrom <= targetDate &&
      (!entry.effectiveTo || targetDate <= entry.effectiveTo)
    ) {
      const rosterPolicy = await AttendancePolicy.findOne({
        _id: entry.attendancePolicyId,
        tenantId,
        isActive: true,
      }).lean();
      if (rosterPolicy) return rosterPolicy;
    }
  }
  return resolveEffectiveAttendancePolicy(conn, tenantId, profile);
}

/**
 * Assigns an AttendancePolicy (Shift) to employees with immutable effectiveFrom..effectiveTo
 * shiftHistory entries, preserving historical records when employees switch shifts.
 */
export async function assignRosterPolicyToEmployees(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof AssignRosterPolicySchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "update");
  const AttendancePolicy = getAttendancePolicyModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const policy = await AttendancePolicy.findOne({
    _id: input.attendancePolicyId,
    tenantId: actor.tenantId,
    isActive: true,
  }).lean();
  if (!policy) {
    throw new Error("Active Attendance Policy / Shift not found");
  }

  const profiles = await HrmsEmployee.find({
    _id: { $in: input.employeeProfileIds },
    tenantId: actor.tenantId,
    isDeleted: false,
  });

  if (profiles.length === 0) {
    throw new Error("No valid employees found");
  }

  const prevDay = new Date(`${input.effectiveFrom}T00:00:00Z`);
  prevDay.setUTCDate(prevDay.getUTCDate() - 1);
  const prevDayStr = prevDay.toISOString().slice(0, 10);

  let updatedCount = 0;
  const errors: { employeeId: string; error: string }[] = [];

  for (const profile of profiles) {
    const check = assertCanManageTarget(scope, String(profile.userId), false);
    if (!check.ok) {
      errors.push({ employeeId: profile.employeeId, error: check.reason });
      continue;
    }

    const hist = profile.shiftHistory ?? [];
    for (const h of hist) {
      if (!h.effectiveTo && h.effectiveFrom < input.effectiveFrom) {
        h.effectiveTo = prevDayStr;
      }
    }
    hist.push({
      attendancePolicyId: policy._id,
      policyName: policy.name,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo ? input.effectiveTo : null,
    });
    profile.shiftHistory = hist;
    profile.defaultShiftId = policy._id;
    await profile.save();
    updatedCount++;
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "EmployeeRoster",
    resourceId: String(policy._id),
    decision: "ALLOW",
    reason: `Assigned shift policy "${policy.name}" from ${input.effectiveFrom} to ${updatedCount} employees`,
    correlationId,
  });

  return { updatedCount, errors };
}

export async function createAttendancePolicy(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateAttendancePolicySchema>
) {
  const AttendancePolicy = getAttendancePolicyModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  let organizationName = input.organizationName ?? "";
  if (input.scopeLevel === "DEPARTMENT" && input.orgUnitId) {
    const unit = await OrgUnit.findById(input.orgUnitId)
      .select("organizationName")
      .lean();
    if (!organizationName && unit?.organizationName) {
      organizationName = unit.organizationName;
    }
  }

  const policy = await AttendancePolicy.create({
    tenantId: actor.tenantId,
    name: input.name,
    policyType: input.policyType ?? "SHIFT_WISE",
    scopeLevel: input.scopeLevel,
    organizationName,
    orgUnitId: input.scopeLevel === "DEPARTMENT" ? input.orgUnitId || null : null,
    checkInTime: input.checkInTime,
    checkOutTime: input.checkOutTime,
    requiredDailyHours: input.requiredDailyHours ?? 8,
    breakMinutes: input.breakMinutes,
    maxLateInMinutes: input.maxLateInMinutes,
    halfDayAfterMinutes: input.halfDayAfterMinutes,
    absentAfterMinutes: input.absentAfterMinutes,
    isOvertimeEnabled: input.isOvertimeEnabled ?? true,
    otThresholdMinutes: input.otThresholdMinutes ?? 60,
    autoCheckoutBufferMinutes: input.autoCheckoutBufferMinutes ?? 240,
    isActive: true,
    createdBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "AttendancePolicy",
    resourceId: String(policy._id),
    decision: "ALLOW",
    reason: `Created ${input.scopeLevel} (${input.policyType}) attendance policy "${input.name}"`,
    correlationId,
  });

  return policy;
}

/**
 * Auto-Checkout Buffer Engine:
 * Closes open check-ins past (scheduledCheckOut + bufferMinutes) by capping
 * clockOutTime at scheduledCheckOut so no unearned overtime is awarded.
 */
export async function runAutoCheckoutBuffer(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  targetDate?: string
) {
  const ist = getNowIST();
  const dateStr = targetDate || ist.date;
  const nowMinutes = parseTimeToMinutes(ist.time) ?? 0;

  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const openRecords = await HrmsAttendance.find({
    tenantId: actor.tenantId,
    attendanceDate: dateStr,
    actualCheckIn: { $ne: "" },
    actualCheckOut: "",
    isLocked: false,
  });

  let closedCount = 0;
  for (const rec of openRecords) {
    const profile = await HrmsEmployee.findById(rec.employeeProfileId)
      .select("orgUnitId organizationName")
      .lean();
    const policy = profile
      ? await resolveEffectiveAttendancePolicy(conn, actor.tenantId, profile)
      : null;
    const bufferMinutes = policy?.autoCheckoutBufferMinutes ?? 240;
    const schedOutMin = parseTimeToMinutes(rec.scheduledCheckOut || "18:30") ?? 1110;

    // Only trigger if evaluating a past date OR current IST time >= scheduledCheckOut + buffer
    const isPastDate = dateStr < ist.date;
    if (!isPastDate && nowMinutes < schedOutMin + bufferMinutes) {
      continue;
    }

    const cappedOut = rec.scheduledCheckOut || "18:30";
    const metrics = calculateAttendanceMetrics({
      scheduledCheckIn: rec.scheduledCheckIn,
      scheduledCheckOut: cappedOut,
      actualCheckIn: rec.actualCheckIn,
      actualCheckOut: cappedOut,
      breakMinutes: rec.breakMinutes,
      graceMinutes: policy?.maxLateInMinutes ?? 10,
      isOvertimeEnabled: policy?.isOvertimeEnabled ?? true,
      otThresholdMinutes: policy?.otThresholdMinutes ?? 60,
    });

    rec.actualCheckOut = cappedOut;
    rec.checkoutType = "AUTO_CHECKOUT";
    rec.totalWorkingMinutes = metrics.totalWorkingMinutes;
    rec.earlyDepartureMinutes = metrics.earlyDepartureMinutes;
    rec.overtimeMinutes = 0; // Never award unearned OT on auto-checkout
    rec.history.push({
      previousStatus: rec.status,
      newStatus: rec.status,
      previousCheckIn: rec.actualCheckIn,
      newCheckIn: rec.actualCheckIn,
      previousCheckOut: "",
      newCheckOut: cappedOut,
      reason: `Auto-checkout triggered after ${bufferMinutes}m buffer`,
      changedBy: actor.id as unknown as typeof rec.userId,
      changedAt: new Date(),
    });
    await rec.save();
    closedCount++;
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Attendance",
    resourceId: dateStr,
    decision: "ALLOW",
    reason: `Auto-checkout buffer (${dateStr}): closed ${closedCount} open records`,
    correlationId,
  });

  return { date: dateStr, closedCount };
}

export async function syncMonthlyAttendanceTrackers(
  conn: Connection,
  actor: SessionUser,
  month: string
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "list");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const Holiday = getHolidayModel(conn);
  const MonthlyTracker = getMonthlyAttendanceTrackerModel(conn);

  const [yStr, mStr] = month.split("-");
  const totalCalendarDays = new Date(
    Date.UTC(Number(yStr), Number(mStr), 0)
  ).getUTCDate();

  let totalWeeklyOffs = 0;
  for (let d = 1; d <= totalCalendarDays; d++) {
    const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, d));
    if (dt.getUTCDay() === 0) totalWeeklyOffs++; // Sunday default
  }

  const empFilter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
    status: { $ne: "EXITED" },
  };
  if (!scope.isUnrestricted) {
    empFilter.userId = { $in: Array.from(scope.visibleUserIds) };
  }

  const [employees, attendanceRows, holidays] = await Promise.all([
    HrmsEmployee.find(empFilter).sort({ employeeId: 1 }).lean(),
    HrmsAttendance.find({
      tenantId: actor.tenantId,
      attendanceDate: { $regex: `^${month}` },
    }).lean(),
    Holiday.find({
      tenantId: actor.tenantId,
      holidayDate: { $regex: `^${month}` },
      status: "PUBLISHED",
    }).lean(),
  ]);

  const totalHolidays = holidays.length;
  const totalWorkingDays = Math.max(
    1,
    totalCalendarDays - totalWeeklyOffs - totalHolidays
  );

  const trackers = [];
  for (const emp of employees) {
    const existing = await MonthlyTracker.findOne({
      tenantId: actor.tenantId,
      employeeProfileId: emp._id,
      month,
    });
    if (existing && existing.status === "LOCKED") {
      trackers.push(existing.toObject());
      continue;
    }

    const empAtt = attendanceRows.filter(
      (a) => String(a.employeeProfileId) === String(emp._id)
    );
    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let leaveDays = 0;
    let totalWorkedMinutes = 0;
    let overtimeMinutes = 0;

    for (const r of empAtt) {
      if (r.status === "PRESENT" || r.status === "WFH" || r.status === "HOLIDAY_WORKING") {
        presentDays++;
      } else if (r.status === "LATE") {
        presentDays++;
        lateDays++;
      } else if (r.status === "HALF_DAY") {
        halfDays++;
      } else if (r.status === "ABSENT") {
        absentDays++;
      } else if (r.status === "ON_LEAVE") {
        leaveDays++;
      }
      totalWorkedMinutes += r.totalWorkingMinutes ?? 0;
      overtimeMinutes += r.overtimeMinutes ?? 0;
    }

    const updated = await MonthlyTracker.findOneAndUpdate(
      {
        tenantId: actor.tenantId,
        employeeProfileId: emp._id,
        month,
      },
      {
        $set: {
          userId: emp.userId,
          employeeId: emp.employeeId,
          fullName: emp.fullName,
          organizationName: emp.organizationName ?? "",
          orgUnitId: emp.orgUnitId ?? null,
          totalCalendarDays,
          totalHolidays,
          totalWeeklyOffs,
          totalWorkingDays,
          presentDays,
          lateDays,
          halfDays,
          absentDays,
          leaveDays,
          totalWorkedMinutes,
          overtimeMinutes,
        },
        $setOnInsert: { status: "DRAFT" },
      },
      { upsert: true, new: true }
    ).lean();
    if (updated) trackers.push(updated);
  }

  return trackers;
}

export async function transitionMonthlyTracker(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  trackerId: string,
  action: "FINALIZE" | "LOCK"
) {
  const MonthlyTracker = getMonthlyAttendanceTrackerModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const tracker = await MonthlyTracker.findOne({
    _id: trackerId,
    tenantId: actor.tenantId,
  });
  if (!tracker) throw new Error("Monthly tracker not found");
  if (tracker.status === "LOCKED") {
    throw new Error("Forbidden: monthly attendance tracker is already locked");
  }

  if (action === "FINALIZE") {
    if (tracker.status !== "DRAFT") {
      throw new Error("Only DRAFT trackers can be finalized");
    }
    tracker.status = "FINALIZED";
    tracker.finalizedBy = actor.id as unknown as typeof tracker.finalizedBy;
    tracker.finalizedAt = new Date();
  } else if (action === "LOCK") {
    if (tracker.status !== "FINALIZED") {
      throw new Error("Tracker must be FINALIZED before locking");
    }
    tracker.status = "LOCKED";
    tracker.lockedBy = actor.id as unknown as typeof tracker.lockedBy;
    tracker.lockedAt = new Date();

    await HrmsAttendance.updateMany(
      {
        tenantId: actor.tenantId,
        employeeProfileId: tracker.employeeProfileId,
        attendanceDate: { $regex: `^${tracker.month}` },
      },
      { $set: { isLocked: true } }
    );
  }

  await tracker.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "approve",
    resourceType: "MonthlyAttendanceTracker",
    resourceId: String(tracker._id),
    decision: "ALLOW",
    reason: `${action} monthly tracker for ${tracker.employeeId} (${tracker.month})`,
    correlationId,
  });

  return tracker;
}

export async function getEmployeeDailyLog(
  conn: Connection,
  actor: SessionUser,
  employeeProfileId: string,
  month: string
) {
  const scope = await resolveHrmsScope(conn, actor, "Attendance", "read");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);

  const profile = await HrmsEmployee.findOne({
    _id: employeeProfileId,
    tenantId: actor.tenantId,
    isDeleted: false,
  }).lean();
  if (!profile) throw new Error("Employee not found");

  const check = assertCanManageTarget(scope, String(profile.userId), true);
  if (!check.ok) throw new Error(check.reason);

  const [policy, records] = await Promise.all([
    resolveEffectiveAttendancePolicy(conn, actor.tenantId, profile),
    HrmsAttendance.find({
      tenantId: actor.tenantId,
      employeeProfileId: profile._id,
      attendanceDate: { $regex: `^${month}` },
    })
      .sort({ attendanceDate: 1 })
      .lean(),
  ]);

  const targetDailyMinutes =
    (policy?.requiredDailyHours ?? 8) * 60;

  return {
    employee: {
      _id: String(profile._id),
      employeeId: profile.employeeId,
      fullName: profile.fullName,
      designation: profile.designation,
      organizationName: profile.organizationName ?? "",
    },
    policy: policy
      ? {
          name: policy.name,
          policyType: policy.policyType,
          checkInTime: policy.checkInTime,
          checkOutTime: policy.checkOutTime,
          requiredDailyHours: policy.requiredDailyHours,
        }
      : null,
    summary: {
      presentDays: records.filter((r) =>
        ["PRESENT", "LATE", "WFH", "HOLIDAY_WORKING"].includes(r.status)
      ).length,
      totalWorkedMinutes: records.reduce(
        (s, r) => s + (r.totalWorkingMinutes ?? 0),
        0
      ),
      totalOvertimeMinutes: records.reduce(
        (s, r) => s + (r.overtimeMinutes ?? 0),
        0
      ),
      targetDailyMinutes,
    },
    logs: records.map((r) => ({
      _id: String(r._id),
      attendanceDate: r.attendanceDate,
      status: r.status,
      actualCheckIn: r.actualCheckIn,
      actualCheckOut: r.actualCheckOut,
      checkoutType: r.checkoutType || "",
      locationAddress: r.locationAddress || "",
      checkOutLocationAddress: r.checkOutLocationAddress || "",
      totalWorkingMinutes: r.totalWorkingMinutes ?? 0,
      overtimeMinutes: r.overtimeMinutes ?? 0,
      deltaMinutes: (r.totalWorkingMinutes ?? 0) - targetDailyMinutes,
    })),
  };
}

import type { Connection } from "mongoose";
import type { z } from "zod";
import {
  getHolidayModel,
  getLeaveApplicationModel,
  getLeaveBalanceModel,
  getLeavePolicyModel,
  getLeavePolicyVersionModel,
  getLeaveTypeModel,
  type ILeavePolicy,
} from "@/models/hrms/LeaveHoliday";
import { getHrmsAttendanceModel } from "@/models/hrms/Attendance";
import { getHrmsEmployeeModel, type IEmployeeProfile } from "@/models/hrms/Employee";
import { getAuditEventModel } from "@/models/AuditEvent";
import {
  assertCanManageTarget,
  assertMakerChecker,
  resolveHrmsScope,
} from "@/lib/hrms/scope";
import { enumerateDateRange } from "@/lib/hrms/services/shift-roster.service";
import type { SessionUser } from "@/types/auth.types";
import type {
  ApplyLeaveSchema,
  CreateHolidaySchema,
  CreateLeavePolicySchema,
  CreateLeaveTypeSchema,
  ReviewLeaveSchema,
} from "@/lib/hrms/dto/leave-holiday.dto";

export function computeClosingBalance(b: {
  openingBalance: number;
  accrued: number;
  used: number;
  pending: number;
  encashed: number;
  expired: number;
}): number {
  return Math.max(
    0,
    Number(
      (
        b.openingBalance +
        b.accrued -
        b.used -
        b.pending -
        b.encashed -
        b.expired
      ).toFixed(2)
    )
  );
}

export function pickHighestPriorityPolicy(
  policies: ILeavePolicy[],
  profile: {
    _id: unknown;
    orgUnitId?: unknown;
    organizationName?: string;
  },
  onDate: string
): ILeavePolicy | null {
  const activeInWindow = policies.filter(
    (p) =>
      p.status === "ACTIVE" &&
      p.effectiveFrom <= onDate &&
      (!p.effectiveUntil || p.effectiveUntil >= onDate)
  );

  // 1. Explicit employee-specific override
  const empMatch = activeInWindow.find(
    (p) =>
      p.scopeLevel === "EMPLOYEE" &&
      p.employeeProfileId &&
      String(p.employeeProfileId) === String(profile._id)
  );
  if (empMatch) return empMatch;

  // 2. Department-specific policy
  const deptMatch = activeInWindow.find(
    (p) =>
      p.scopeLevel === "DEPARTMENT" &&
      p.orgUnitId &&
      profile.orgUnitId &&
      String(p.orgUnitId) === String(profile.orgUnitId)
  );
  if (deptMatch) return deptMatch;

  // 3. Organisation-specific policy
  const orgMatch = activeInWindow.find(
    (p) =>
      p.scopeLevel === "ORGANIZATION" &&
      p.organizationName &&
      profile.organizationName &&
      p.organizationName === profile.organizationName
  );
  if (orgMatch) return orgMatch;

  // 4. Tenant-level default policy
  const defaultMatch = activeInWindow.find(
    (p) => p.scopeLevel === "TENANT_DEFAULT"
  );
  return defaultMatch ?? null;
}

export function computeLeaveDays(
  startDate: string,
  endDate: string,
  isHalfDay: boolean,
  holidayDates: Set<string>
): number {
  if (isHalfDay) return 0.5;
  const dates = enumerateDateRange(startDate, endDate);
  if (dates.length === 0) return 0;
  const workingDates = dates.filter((d) => !holidayDates.has(d));
  return workingDates.length;
}

export async function resolveEffectiveLeavePolicy(
  conn: Connection,
  tenantId: string,
  profile: Pick<IEmployeeProfile, "_id" | "orgUnitId" | "organizationName">,
  leaveTypeCode: string,
  onDate: string
): Promise<ILeavePolicy | null> {
  const LeavePolicy = getLeavePolicyModel(conn);
  const candidates = await LeavePolicy.find({
    tenantId,
    leaveTypeCode: leaveTypeCode.toUpperCase(),
    status: "ACTIVE",
  })
    .sort({ version: -1, updatedAt: -1 })
    .lean();

  return pickHighestPriorityPolicy(candidates, profile, onDate);
}

export async function ensureDefaultLeaveTypes(conn: Connection, tenantId: string) {
  const LeaveType = getLeaveTypeModel(conn);
  const count = await LeaveType.countDocuments({ tenantId });
  if (count > 0) return;

  await LeaveType.insertMany([
    { tenantId, code: "CL", name: "Casual Leave", isPaid: true, allowHalfDay: true, requiresDocument: false },
    { tenantId, code: "SL", name: "Sick Leave", isPaid: true, allowHalfDay: true, requiresDocument: false },
    { tenantId, code: "EL", name: "Earned Leave", isPaid: true, allowHalfDay: false, requiresDocument: false },
    { tenantId, code: "UL", name: "Unpaid Leave", isPaid: false, allowHalfDay: true, requiresDocument: false },
  ]);
}

export async function createLeaveType(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateLeaveTypeSchema>
) {
  const LeaveType = getLeaveTypeModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const code = input.code.toUpperCase();
  const existing = await LeaveType.findOne({ tenantId: actor.tenantId, code }).lean();
  if (existing) throw new Error(`Leave type ${code} already exists`);

  const created = await LeaveType.create({
    tenantId: actor.tenantId,
    code,
    name: input.name,
    isPaid: input.isPaid,
    allowHalfDay: input.allowHalfDay,
    requiresDocument: input.requiresDocument,
    isActive: true,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "LeaveType",
    resourceId: String(created._id),
    decision: "ALLOW",
    reason: `Created leave type ${code}`,
    correlationId,
  });

  return created;
}

export async function createLeavePolicy(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateLeavePolicySchema>
) {
  const LeavePolicy = getLeavePolicyModel(conn);
  const LeavePolicyVersion = getLeavePolicyVersionModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const policy = await LeavePolicy.create({
    tenantId: actor.tenantId,
    name: input.name,
    scopeLevel: input.scopeLevel,
    employeeProfileId: input.employeeProfileId || null,
    organizationName: input.organizationName ?? "",
    orgUnitId: input.orgUnitId || null,
    leaveTypeCode: input.leaveTypeCode.toUpperCase(),
    annualEntitlement: input.annualEntitlement,
    accrualFrequency: input.accrualFrequency,
    maxCarryForward: input.maxCarryForward,
    encashmentAllowed: input.encashmentAllowed,
    probationEligible: input.probationEligible,
    minNoticeDays: input.minNoticeDays,
    maxConsecutiveDays: input.maxConsecutiveDays,
    allowHalfDay: input.allowHalfDay,
    documentRequiredAfterDays: input.documentRequiredAfterDays,
    effectiveFrom: input.effectiveFrom,
    effectiveUntil: input.effectiveUntil ?? "",
    status: "ACTIVE",
    version: 1,
    createdBy: actor.id,
  });

  await LeavePolicyVersion.create({
    tenantId: actor.tenantId,
    policyId: policy._id,
    version: 1,
    snapshot: policy.toObject() as unknown as Record<string, unknown>,
    changedBy: actor.id,
    reason: input.reason || "Initial policy configuration",
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "LeavePolicy",
    resourceId: String(policy._id),
    decision: "ALLOW",
    reason: `Created ${input.scopeLevel} leave policy "${input.name}" (${input.leaveTypeCode})`,
    correlationId,
  });

  return policy;
}

export async function getOrInitLeaveBalances(
  conn: Connection,
  tenantId: string,
  profile: IEmployeeProfile,
  year: number
) {
  await ensureDefaultLeaveTypes(conn, tenantId);
  const LeaveType = getLeaveTypeModel(conn);
  const LeaveBalance = getLeaveBalanceModel(conn);

  const types = await LeaveType.find({ tenantId, isActive: true }).lean();
  const balances = await LeaveBalance.find({
    tenantId,
    employeeProfileId: profile._id,
    year,
  }).lean();

  const existingCodes = new Set(balances.map((b) => b.leaveTypeCode));
  const today = new Date().toISOString().slice(0, 10);

  for (const lt of types) {
    if (existingCodes.has(lt.code)) continue;
    const policy = await resolveEffectiveLeavePolicy(
      conn,
      tenantId,
      profile,
      lt.code,
      today
    );
    const entitlement =
      policy?.annualEntitlement ?? (lt.code === "CL" ? 12 : lt.code === "SL" ? 8 : lt.code === "EL" ? 15 : 0);

    const created = await LeaveBalance.create({
      tenantId,
      employeeProfileId: profile._id,
      userId: profile.userId,
      employeeId: profile.employeeId,
      leaveTypeCode: lt.code,
      year,
      openingBalance: entitlement,
      accrued: 0,
      used: 0,
      pending: 0,
      encashed: 0,
      expired: 0,
      closingBalance: entitlement,
    });
    balances.push(created.toObject());
  }

  return balances;
}

export async function applyForLeave(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof ApplyLeaveSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Leave", "create");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const LeaveType = getLeaveTypeModel(conn);
  const LeaveBalance = getLeaveBalanceModel(conn);
  const LeaveApplication = getLeaveApplicationModel(conn);
  const Holiday = getHolidayModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  if (input.startDate > input.endDate) {
    throw new Error("Start date must be before or equal to end date");
  }
  if (input.isHalfDay && input.startDate !== input.endDate) {
    throw new Error("Half-day leave must have matching start and end dates");
  }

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

  if (!profile) throw new Error("Employee profile not found");

  const check = assertCanManageTarget(scope, String(profile.userId), true);
  if (!check.ok) throw new Error(check.reason);

  await ensureDefaultLeaveTypes(conn, actor.tenantId);
  const leaveType = await LeaveType.findOne({
    tenantId: actor.tenantId,
    code: input.leaveTypeCode.toUpperCase(),
    isActive: true,
  }).lean();
  if (!leaveType) throw new Error("Active leave type not found");

  if (input.isHalfDay && !leaveType.allowHalfDay) {
    throw new Error(`Half-day leave is not permitted for ${leaveType.name}`);
  }

  // Exclude published holidays from leave day count
  const holidays = await Holiday.find({
    tenantId: actor.tenantId,
    status: "PUBLISHED",
    holidayDate: { $gte: input.startDate, $lte: input.endDate },
  })
    .select("holidayDate")
    .lean();
  const holidaySet = new Set(holidays.map((h) => h.holidayDate));

  const totalDays = computeLeaveDays(
    input.startDate,
    input.endDate,
    input.isHalfDay,
    holidaySet
  );
  if (totalDays <= 0) {
    throw new Error("Selected range falls entirely on published holidays");
  }

  const policy = await resolveEffectiveLeavePolicy(
    conn,
    actor.tenantId,
    profile,
    leaveType.code,
    input.startDate
  );

  if (policy) {
    if (!policy.probationEligible && profile.status === "PROBATION") {
      throw new Error(`Policy "${policy.name}" does not allow ${leaveType.name} during probation`);
    }
    if (totalDays > policy.maxConsecutiveDays) {
      throw new Error(`Exceeds max consecutive leave (${policy.maxConsecutiveDays} days)`);
    }
    if (
      policy.documentRequiredAfterDays > 0 &&
      totalDays >= policy.documentRequiredAfterDays &&
      !input.documentUrl
    ) {
      throw new Error(`Supporting document is required for >= ${policy.documentRequiredAfterDays} days`);
    }
  }

  const year = Number(input.startDate.slice(0, 4));
  await getOrInitLeaveBalances(conn, actor.tenantId, profile, year);

  const balance = await LeaveBalance.findOne({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    leaveTypeCode: leaveType.code,
    year,
  });

  if (leaveType.isPaid && balance && balance.closingBalance < totalDays) {
    throw new Error(
      `Insufficient ${leaveType.code} balance (${balance.closingBalance} available, ${totalDays} requested)`
    );
  }

  if (balance) {
    balance.pending = Number((balance.pending + totalDays).toFixed(2));
    balance.closingBalance = computeClosingBalance(balance);
    await balance.save();
  }

  const application = await LeaveApplication.create({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    userId: profile.userId,
    employeeId: profile.employeeId,
    fullName: profile.fullName,
    organizationName: profile.organizationName ?? "",
    orgUnitId: profile.orgUnitId ?? null,
    leaveTypeCode: leaveType.code,
    leaveTypeName: leaveType.name,
    isPaid: leaveType.isPaid,
    startDate: input.startDate,
    endDate: input.endDate,
    isHalfDay: input.isHalfDay,
    halfDaySession: input.halfDaySession ?? "",
    totalDays,
    reason: input.reason,
    documentUrl: input.documentUrl ?? "",
    policyVersionSnapshot: policy ? (policy as unknown as Record<string, unknown>) : null,
    status: "PENDING",
    appliedBy: actor.id,
    approvalHistory: [
      {
        action: "APPLIED",
        actorId: actor.id as unknown as typeof profile.userId,
        comment: input.reason,
        timestamp: new Date(),
      },
    ],
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "LeaveApplication",
    resourceId: String(application._id),
    decision: "ALLOW",
    reason: `Applied ${totalDays}d ${leaveType.code} (${input.startDate}..${input.endDate})`,
    correlationId,
  });

  return application;
}

export async function reviewLeaveApplication(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  applicationId: string,
  input: z.infer<typeof ReviewLeaveSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Leave", "approve");
  const LeaveApplication = getLeaveApplicationModel(conn);
  const LeaveBalance = getLeaveBalanceModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const Holiday = getHolidayModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const app = await LeaveApplication.findOne({
    _id: applicationId,
    tenantId: actor.tenantId,
  });
  if (!app) throw new Error("Leave application not found");

  if (app.status !== "PENDING" && app.status !== "CLARIFICATION_REQUIRED") {
    throw new Error(`Leave application is already ${app.status}`);
  }

  if (input.action === "CANCELLED") {
    if (String(app.appliedBy) !== actor.id && actor.hierarchyLevel > 1) {
      throw new Error("Forbidden: only the applicant or administrator can cancel");
    }
  } else {
    // Maker-Checker guard: cannot approve/reject own leave!
    const mc = assertMakerChecker(actor.id, app.appliedBy);
    if (!mc.ok) throw new Error(mc.reason);

    const check = assertCanManageTarget(scope, String(app.userId), false);
    if (!check.ok) throw new Error(check.reason);
  }

  const year = Number(app.startDate.slice(0, 4));
  const balance = await LeaveBalance.findOne({
    tenantId: actor.tenantId,
    employeeProfileId: app.employeeProfileId,
    leaveTypeCode: app.leaveTypeCode,
    year,
  });

  if (input.action === "APPROVED") {
    if (balance) {
      balance.pending = Math.max(0, Number((balance.pending - app.totalDays).toFixed(2)));
      balance.used = Number((balance.used + app.totalDays).toFixed(2));
      balance.closingBalance = computeClosingBalance(balance);
      await balance.save();
    }

    // Sync approved leave into HrmsAttendance (skip holidays and locked records)
    const holidays = await Holiday.find({
      tenantId: actor.tenantId,
      status: "PUBLISHED",
      holidayDate: { $gte: app.startDate, $lte: app.endDate },
    })
      .select("holidayDate")
      .lean();
    const holidaySet = new Set(holidays.map((h) => h.holidayDate));
    const dates = enumerateDateRange(app.startDate, app.endDate).filter(
      (d) => !holidaySet.has(d)
    );

    for (const d of dates) {
      const existingAtt = await HrmsAttendance.findOne({
        tenantId: actor.tenantId,
        employeeProfileId: app.employeeProfileId,
        attendanceDate: d,
      }).lean();
      if (existingAtt?.isLocked) continue;

      await HrmsAttendance.findOneAndUpdate(
        {
          tenantId: actor.tenantId,
          employeeProfileId: app.employeeProfileId,
          attendanceDate: d,
        },
        {
          $set: {
            userId: app.userId,
            employeeId: app.employeeId,
            fullName: app.fullName,
            organizationName: app.organizationName ?? "",
            orgUnitId: app.orgUnitId ?? null,
            status: app.isHalfDay ? "HALF_DAY" : "ON_LEAVE",
            source: "LEAVE_SYNC",
            approvedBy: actor.id,
            correctionReason: `Approved ${app.leaveTypeCode}: ${app.reason}`,
          },
        },
        { upsert: true }
      );
    }
  } else if (input.action === "REJECTED" || input.action === "CANCELLED") {
    if (balance) {
      balance.pending = Math.max(0, Number((balance.pending - app.totalDays).toFixed(2)));
      balance.closingBalance = computeClosingBalance(balance);
      await balance.save();
    }
  }

  app.status = input.action;
  app.reviewedBy = actor.id as unknown as typeof app.reviewedBy;
  app.approvalHistory.push({
    action: input.action,
    actorId: actor.id as unknown as typeof app.userId,
    comment: input.comment ?? "",
    timestamp: new Date(),
  });
  await app.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.action === "APPROVED" ? "approve" : "update",
    resourceType: "LeaveApplication",
    resourceId: String(app._id),
    decision: "ALLOW",
    reason: `${input.action} leave application for ${app.employeeId} (${app.startDate}..${app.endDate})`,
    correlationId,
  });

  return app;
}

export async function createHoliday(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateHolidaySchema>
) {
  const Holiday = getHolidayModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const year = Number(input.holidayDate.slice(0, 4));
  const duplicate = await Holiday.findOne({
    tenantId: actor.tenantId,
    holidayDate: input.holidayDate,
    scopeType: input.scopeType,
    organizationName: input.organizationName ?? "",
    orgUnitId: input.orgUnitId || null,
  }).lean();

  if (duplicate) {
    throw new Error(
      `Holiday already exists on ${input.holidayDate} for ${input.scopeType} scope`
    );
  }

  const holiday = await Holiday.create({
    tenantId: actor.tenantId,
    name: input.name,
    holidayDate: input.holidayDate,
    year,
    holidayType: input.holidayType,
    description: input.description ?? "",
    scopeType: input.scopeType,
    organizationName: input.organizationName ?? "",
    orgUnitId: input.orgUnitId || null,
    branch: input.branch ?? "",
    isPaidHoliday: input.isPaidHoliday,
    isOptional: input.isOptional,
    status: "DRAFT",
    createdBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "Holiday",
    resourceId: String(holiday._id),
    decision: "ALLOW",
    reason: `Created holiday "${input.name}" on ${input.holidayDate}`,
    correlationId,
  });

  return holiday;
}

export async function publishHolidayAndSyncAttendance(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  holidayId: string
) {
  const Holiday = getHolidayModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const holiday = await Holiday.findOne({
    _id: holidayId,
    tenantId: actor.tenantId,
  });
  if (!holiday) throw new Error("Holiday not found");

  holiday.status = "PUBLISHED";
  holiday.publishedBy = actor.id as unknown as typeof holiday.publishedBy;
  await holiday.save();

  const empFilter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
    status: { $ne: "EXITED" },
  };
  if (holiday.scopeType === "ORGANIZATION" && holiday.organizationName) {
    empFilter.organizationName = holiday.organizationName;
  } else if (holiday.scopeType === "DEPARTMENT" && holiday.orgUnitId) {
    empFilter.orgUnitId = holiday.orgUnitId;
  }

  const employees = await HrmsEmployee.find(empFilter).lean();
  let syncedCount = 0;

  for (const emp of employees) {
    const existing = await HrmsAttendance.findOne({
      tenantId: actor.tenantId,
      employeeProfileId: emp._id,
      attendanceDate: holiday.holidayDate,
    }).lean();

    if (existing?.isLocked || existing?.status === "HOLIDAY_WORKING") {
      continue;
    }

    await HrmsAttendance.findOneAndUpdate(
      {
        tenantId: actor.tenantId,
        employeeProfileId: emp._id,
        attendanceDate: holiday.holidayDate,
      },
      {
        $set: {
          userId: emp.userId,
          employeeId: emp.employeeId,
          fullName: emp.fullName,
          organizationName: emp.organizationName ?? "",
          orgUnitId: emp.orgUnitId ?? null,
          status: "HOLIDAY",
          source: "HOLIDAY_SYNC",
          correctionReason: `Holiday: ${holiday.name}`,
        },
      },
      { upsert: true }
    );
    syncedCount++;
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Holiday",
    resourceId: String(holiday._id),
    decision: "ALLOW",
    reason: `Published holiday "${holiday.name}" and synced ${syncedCount} attendance records`,
    correlationId,
  });

  return { holiday, syncedCount };
}

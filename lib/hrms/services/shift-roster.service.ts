import type { Connection } from "mongoose";
import type { z } from "zod";
import {
  getRosterModel,
  getShiftAssignmentModel,
  getShiftModel,
} from "@/models/hrms/ShiftRoster";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getAuditEventModel } from "@/models/AuditEvent";
import {
  assertCanManageTarget,
  assertMakerChecker,
  resolveHrmsScope,
} from "@/lib/hrms/scope";
import type { SessionUser } from "@/types/auth.types";
import type {
  AssignShiftSchema,
  CreateRosterSchema,
  CreateShiftSchema,
  DuplicateRosterSchema,
  PublishRosterSchema,
  UpdateShiftSchema,
} from "@/lib/hrms/dto/shift-roster.dto";

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function computeShiftWorkingMinutes(
  startTime: string,
  endTime: string,
  breakMinutes: number
): number {
  let diff = toMinutes(endTime) - toMinutes(startTime);
  if (diff <= 0) diff += 24 * 60;
  return Math.max(0, diff - Math.max(0, breakMinutes));
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }
  const dates: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end && dates.length < 62) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function getShiftIntervalMs(
  dateStr: string,
  startTime: string,
  endTime: string
): { startMs: number; endMs: number } {
  const base = Date.parse(`${dateStr}T00:00:00Z`);
  const sMin = toMinutes(startTime);
  const eMin = toMinutes(endTime);
  const startMs = base + sMin * 60_000;
  const durationMin = eMin <= sMin ? eMin + 1440 - sMin : eMin - sMin;
  return { startMs, endMs: startMs + durationMin * 60_000 };
}

export function doShiftIntervalsOverlap(
  a: { date: string; startTime: string; endTime: string },
  b: { date: string; startTime: string; endTime: string }
): boolean {
  const intA = getShiftIntervalMs(a.date, a.startTime, a.endTime);
  const intB = getShiftIntervalMs(b.date, b.startTime, b.endTime);
  return intA.startMs < intB.endMs && intB.startMs < intA.endMs;
}

export function computeRestMinutesGap(
  a: { date: string; startTime: string; endTime: string },
  b: { date: string; startTime: string; endTime: string }
): number {
  const intA = getShiftIntervalMs(a.date, a.startTime, a.endTime);
  const intB = getShiftIntervalMs(b.date, b.startTime, b.endTime);
  if (intA.startMs < intB.endMs && intB.startMs < intA.endMs) {
    return 0; // overlapping
  }
  if (intA.endMs <= intB.startMs) {
    return Math.round((intB.startMs - intA.endMs) / 60_000);
  }
  return Math.round((intA.startMs - intB.endMs) / 60_000);
}

export async function listShifts(conn: Connection, tenantId: string, activeOnly = false) {
  const Shift = getShiftModel(conn);
  const filter: Record<string, unknown> = { tenantId };
  if (activeOnly) filter.isActive = true;
  return Shift.find(filter).sort({ createdAt: -1 }).lean();
}

export async function createShift(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateShiftSchema>
) {
  const Shift = getShiftModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const code = input.code.toUpperCase();
  const exists = await Shift.findOne({ tenantId: actor.tenantId, code }).lean();
  if (exists) {
    throw new Error(`Shift code ${code} already exists`);
  }

  const workingMinutes = computeShiftWorkingMinutes(
    input.startTime,
    input.endTime,
    input.breakMinutes
  );

  const shift = await Shift.create({
    tenantId: actor.tenantId,
    name: input.name,
    code,
    startTime: input.startTime,
    endTime: input.endTime,
    breakMinutes: input.breakMinutes,
    workingMinutes,
    graceMinutes: input.graceMinutes,
    overtimeEnabled: input.overtimeEnabled,
    overtimeThresholdMinutes: input.overtimeThresholdMinutes,
    weeklyOffDays: input.weeklyOffDays,
    isNightShift: input.isNightShift,
    isActive: true,
    createdBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "Shift",
    resourceId: String(shift._id),
    decision: "ALLOW",
    reason: `Created shift ${shift.code} (${shift.startTime}-${shift.endTime})`,
    correlationId,
  });

  return shift;
}

export async function updateShift(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  shiftId: string,
  input: z.infer<typeof UpdateShiftSchema>
) {
  const Shift = getShiftModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const existing = await Shift.findOne({ _id: shiftId, tenantId: actor.tenantId });
  if (!existing) throw new Error("Shift not found");

  if (input.name !== undefined) existing.name = input.name;
  if (input.startTime !== undefined) existing.startTime = input.startTime;
  if (input.endTime !== undefined) existing.endTime = input.endTime;
  if (input.breakMinutes !== undefined) existing.breakMinutes = input.breakMinutes;
  if (input.graceMinutes !== undefined) existing.graceMinutes = input.graceMinutes;
  if (input.overtimeEnabled !== undefined) existing.overtimeEnabled = input.overtimeEnabled;
  if (input.overtimeThresholdMinutes !== undefined) {
    existing.overtimeThresholdMinutes = input.overtimeThresholdMinutes;
  }
  if (input.weeklyOffDays !== undefined) existing.weeklyOffDays = input.weeklyOffDays;
  if (input.isNightShift !== undefined) existing.isNightShift = input.isNightShift;
  if (input.isActive !== undefined) existing.isActive = input.isActive;

  existing.workingMinutes = computeShiftWorkingMinutes(
    existing.startTime,
    existing.endTime,
    existing.breakMinutes
  );

  await existing.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Shift",
    resourceId: String(existing._id),
    decision: "ALLOW",
    reason: `Updated shift ${existing.code}`,
    correlationId,
  });

  return existing;
}

export async function createRoster(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateRosterSchema>
) {
  const Roster = getRosterModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  if (input.startDate > input.endDate) {
    throw new Error("Roster startDate must be before or equal to endDate");
  }

  let organizationName = input.organizationName ?? "";
  if (input.orgUnitId && !organizationName) {
    const unit = await OrgUnit.findById(input.orgUnitId)
      .select("organizationName")
      .lean();
    organizationName = unit?.organizationName ?? "";
  }

  const roster = await Roster.create({
    tenantId: actor.tenantId,
    title: input.title,
    scopeType: input.scopeType,
    organizationName,
    orgUnitId: input.orgUnitId || null,
    teamName: input.teamName ?? "",
    startDate: input.startDate,
    endDate: input.endDate,
    status: "DRAFT",
    notes: input.notes ?? "",
    createdBy: actor.id,
  });

  if (input.shiftId && input.employeeProfileIds?.length) {
    await assignShiftsToEmployees(conn, actor, correlationId, {
      rosterId: String(roster._id),
      employeeProfileIds: input.employeeProfileIds,
      shiftId: input.shiftId,
      startDate: input.startDate,
      endDate: input.endDate,
      isHolidayShift: false,
      minRestMinutes: 600,
      maxWeeklyMinutes: 2880,
      setAsDefaultShift: false,
    });
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "Roster",
    resourceId: String(roster._id),
    decision: "ALLOW",
    reason: `Created ${input.scopeType} roster "${input.title}" (${input.startDate}..${input.endDate})`,
    correlationId,
  });

  return roster;
}

export async function duplicateRoster(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof DuplicateRosterSchema>
) {
  const Roster = getRosterModel(conn);
  const ShiftAssignment = getShiftAssignmentModel(conn);

  const source = await Roster.findOne({
    _id: input.sourceRosterId,
    tenantId: actor.tenantId,
  }).lean();
  if (!source) throw new Error("Source roster not found");

  const newRoster = await createRoster(conn, actor, correlationId, {
    title: input.title,
    scopeType: source.scopeType,
    organizationName: source.organizationName ?? "",
    orgUnitId: source.orgUnitId ? String(source.orgUnitId) : null,
    teamName: source.teamName ?? "",
    startDate: input.startDate,
    endDate: input.endDate,
    notes: `Duplicated from ${source.title}`,
  });

  const sourceAssignments = await ShiftAssignment.find({
    tenantId: actor.tenantId,
    rosterId: source._id,
    status: { $ne: "CANCELLED" },
  }).lean();

  if (sourceAssignments.length > 0) {
    const newDates = enumerateDateRange(input.startDate, input.endDate);
    const sourceStartMs = Date.parse(`${source.startDate}T00:00:00Z`);

    const docsToInsert = [];
    for (const a of sourceAssignments) {
      const offsetDays = Math.round(
        (Date.parse(`${a.assignmentDate}T00:00:00Z`) - sourceStartMs) / 86_400_000
      );
      const targetDate = newDates[offsetDays];
      if (!targetDate) continue;
      docsToInsert.push({
        tenantId: actor.tenantId,
        rosterId: newRoster._id,
        employeeProfileId: a.employeeProfileId,
        userId: a.userId,
        employeeId: a.employeeId,
        fullName: a.fullName,
        organizationName: a.organizationName,
        orgUnitId: a.orgUnitId,
        shiftId: a.shiftId,
        shiftCode: a.shiftCode,
        shiftName: a.shiftName,
        startTime: a.startTime,
        endTime: a.endTime,
        breakMinutes: a.breakMinutes,
        graceMinutes: a.graceMinutes,
        isNightShift: a.isNightShift,
        assignmentDate: targetDate,
        isWeeklyOff: a.isWeeklyOff,
        isHolidayShift: a.isHolidayShift,
        status: "SCHEDULED",
        assignedBy: actor.id,
      });
    }
    if (docsToInsert.length > 0) {
      await ShiftAssignment.insertMany(docsToInsert);
    }
  }

  return newRoster;
}

export async function transitionRosterStatus(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  rosterId: string,
  input: z.infer<typeof PublishRosterSchema>
) {
  const Roster = getRosterModel(conn);
  const ShiftAssignment = getShiftAssignmentModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const roster = await Roster.findOne({ _id: rosterId, tenantId: actor.tenantId });
  if (!roster) throw new Error("Roster not found");

  if (input.action === "SUBMIT") {
    roster.status = "PENDING_APPROVAL";
  } else if (input.action === "APPROVE_PUBLISH") {
    const mc = assertMakerChecker(actor.id, roster.createdBy);
    if (!mc.ok) {
      throw new Error(mc.reason);
    }
    roster.status = "PUBLISHED";
    roster.approvedBy = actor.id as unknown as typeof roster.approvedBy;
    roster.publishedAt = new Date();

    await ShiftAssignment.updateMany(
      { tenantId: actor.tenantId, rosterId: roster._id, status: "SCHEDULED" },
      { $set: { status: "PUBLISHED" } }
    );
  } else if (input.action === "ARCHIVE") {
    roster.status = "ARCHIVED";
  }

  await roster.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.action === "APPROVE_PUBLISH" ? "approve" : "update",
    resourceType: "Roster",
    resourceId: String(roster._id),
    decision: "ALLOW",
    reason: `Roster "${roster.title}" transitioned via ${input.action}`,
    correlationId,
  });

  return roster;
}

export async function assignShiftsToEmployees(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof AssignShiftSchema>
) {
  const scope = await resolveHrmsScope(conn, actor, "Roster", "update");
  const Shift = getShiftModel(conn);
  const ShiftAssignment = getShiftAssignmentModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const shift = await Shift.findOne({
    _id: input.shiftId,
    tenantId: actor.tenantId,
    isActive: true,
  }).lean();
  if (!shift) throw new Error("Active shift not found");

  const dates = enumerateDateRange(input.startDate, input.endDate);
  if (dates.length === 0) {
    throw new Error("Invalid assignment date range");
  }

  const profiles = await HrmsEmployee.find({
    _id: { $in: input.employeeProfileIds },
    tenantId: actor.tenantId,
    isDeleted: false,
  }).lean();

  if (profiles.length === 0) {
    throw new Error("No valid employees found");
  }

  // Query surrounding dates (+/- 1 day) to verify overlap & minimum rest periods
  const startMinus1 = new Date(`${dates[0]}T00:00:00Z`);
  startMinus1.setUTCDate(startMinus1.getUTCDate() - 1);
  const endPlus1 = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
  endPlus1.setUTCDate(endPlus1.getUTCDate() + 1);

  const existingAll = await ShiftAssignment.find({
    tenantId: actor.tenantId,
    employeeProfileId: { $in: profiles.map((p) => p._id) },
    assignmentDate: {
      $gte: startMinus1.toISOString().slice(0, 10),
      $lte: endPlus1.toISOString().slice(0, 10),
    },
    status: { $ne: "CANCELLED" },
  }).lean();

  const createdAssignments = [];
  const errors: { employeeId: string; date?: string; error: string }[] = [];

  for (const profile of profiles) {
    const check = assertCanManageTarget(scope, String(profile.userId), false);
    if (!check.ok) {
      errors.push({ employeeId: profile.employeeId, error: check.reason });
      continue;
    }

    const empExisting = existingAll.filter(
      (a) => String(a.employeeProfileId) === String(profile._id)
    );

    let empWeeklyMinutes = empExisting
      .filter((a) => !a.isWeeklyOff)
      .reduce(
        (sum, a) =>
          sum + computeShiftWorkingMinutes(a.startTime, a.endTime, a.breakMinutes),
        0
      );

    for (const dateStr of dates) {
      const dayOfWeek = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      const isWeeklyOff = shift.weeklyOffDays.includes(dayOfWeek);

      const candidate = {
        date: dateStr,
        startTime: shift.startTime,
        endTime: shift.endTime,
      };

      // Check overlapping shifts
      const overlap = empExisting.find((ex) =>
        doShiftIntervalsOverlap(candidate, {
          date: ex.assignmentDate,
          startTime: ex.startTime,
          endTime: ex.endTime,
        })
      );
      if (overlap) {
        errors.push({
          employeeId: profile.employeeId,
          date: dateStr,
          error: `Overlaps with existing shift ${overlap.shiftCode} (${overlap.startTime}-${overlap.endTime})`,
        });
        continue;
      }

      // Check minimum rest period against adjacent shifts
      if (!isWeeklyOff && input.minRestMinutes > 0) {
        const restViolation = empExisting.find((ex) => {
          if (ex.isWeeklyOff) return false;
          const gap = computeRestMinutesGap(candidate, {
            date: ex.assignmentDate,
            startTime: ex.startTime,
            endTime: ex.endTime,
          });
          return gap < input.minRestMinutes;
        });
        if (restViolation) {
          errors.push({
            employeeId: profile.employeeId,
            date: dateStr,
            error: `Violates minimum rest period (${input.minRestMinutes}m) with shift on ${restViolation.assignmentDate}`,
          });
          continue;
        }
      }

      if (!isWeeklyOff) {
        empWeeklyMinutes += shift.workingMinutes;
        if (dates.length <= 7 && empWeeklyMinutes > input.maxWeeklyMinutes) {
          errors.push({
            employeeId: profile.employeeId,
            date: dateStr,
            error: `Exceeds weekly working limit (${Math.round(
              input.maxWeeklyMinutes / 60
            )}h)`,
          });
          continue;
        }
      }

      const created = await ShiftAssignment.create({
        tenantId: actor.tenantId,
        rosterId: input.rosterId || null,
        employeeProfileId: profile._id,
        userId: profile.userId,
        employeeId: profile.employeeId,
        fullName: profile.fullName,
        organizationName: profile.organizationName ?? "",
        orgUnitId: profile.orgUnitId ?? null,
        shiftId: shift._id,
        shiftCode: shift.code,
        shiftName: shift.name,
        startTime: shift.startTime,
        endTime: shift.endTime,
        breakMinutes: shift.breakMinutes,
        graceMinutes: shift.graceMinutes,
        isNightShift: shift.isNightShift,
        assignmentDate: dateStr,
        isWeeklyOff,
        isHolidayShift: input.isHolidayShift,
        status: "SCHEDULED",
        assignedBy: actor.id,
      });

      empExisting.push(created.toObject());
      createdAssignments.push(created);
    }

    if (createdAssignments.length > 0) {
      const updateOps: Record<string, unknown> = {
        $push: {
          shiftHistory: {
            shiftId: shift._id,
            shiftCode: shift.code,
            shiftName: shift.name,
            effectiveFrom: input.startDate,
            effectiveTo: input.endDate,
          },
        },
      };
      if (input.setAsDefaultShift) {
        updateOps.$set = { defaultShiftId: shift._id };
      }
      await HrmsEmployee.updateOne({ _id: profile._id }, updateOps);
    }
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "ShiftAssignment",
    resourceId: String(shift._id),
    decision: "ALLOW",
    reason: `Assigned shift ${shift.code} (${createdAssignments.length} slots created, ${errors.length} skipped)`,
    correlationId,
  });

  return { createdCount: createdAssignments.length, errors, createdAssignments };
}

/**
 * Resolves scheduled shift timings for attendance calculation from published/scheduled roster.
 */
export async function resolveScheduledShiftForEmployee(
  conn: Connection,
  tenantId: string,
  employeeProfileId: string,
  attendanceDate: string
): Promise<{
  shiftId: string | null;
  scheduledCheckIn: string;
  scheduledCheckOut: string;
  breakMinutes: number;
  graceMinutes: number;
} | null> {
  const ShiftAssignment = getShiftAssignmentModel(conn);
  const assignment = await ShiftAssignment.findOne({
    tenantId,
    employeeProfileId,
    assignmentDate: attendanceDate,
    status: { $in: ["PUBLISHED", "SCHEDULED"] },
  })
    .sort({ status: 1 }) // PUBLISHED sorts before SCHEDULED alphabetically
    .lean();

  if (!assignment) return null;
  return {
    shiftId: String(assignment.shiftId),
    scheduledCheckIn: assignment.startTime,
    scheduledCheckOut: assignment.endTime,
    breakMinutes: assignment.breakMinutes,
    graceMinutes: assignment.graceMinutes,
  };
}

import type { Connection } from "mongoose";
import type { z } from "zod";
import {
  getPayrollTrackV2Model,
  getPayslipModel,
  getSalaryStructureModel,
  type ISalaryStructureV2,
} from "@/models/hrms/Payroll";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import {
  getHrmsAttendanceModel,
  getMonthlyAttendanceTrackerModel,
} from "@/models/hrms/Attendance";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getAuditEventModel } from "@/models/AuditEvent";
import { assertMakerChecker } from "@/lib/hrms/scope";
import type { SessionUser } from "@/types/auth.types";
import type {
  CreateSalaryStructureSchema,
  GeneratePayrollV2Schema,
  OverridePayrollV2Schema,
  TransitionPayrollV2Schema,
} from "@/lib/hrms/dto/payroll.dto";

export function computePayrollV2FromTracker(input: {
  monthlyBaseCTCRupees: number;
  tracker: {
    totalCalendarDays: number;
    totalWeeklyOffs: number;
    totalWorkingDays: number;
    presentDays: number;
    leaveDays: number;
    totalHolidays: number;
    halfDays: number;
    absentDays: number;
    lateDays: number;
    overtimeMinutes: number;
  };
  policy?: Partial<ISalaryStructureV2>;
}) {
  const basicPct = input.policy?.basicPercentageOfCTC ?? 50;
  const hraPct = input.policy?.hraPercentageOfBasic ?? 20;
  const specialFixedPaise = Math.round((input.policy?.specialAllowanceAmount ?? 0) * 100);
  const conveyanceFixedPaise = Math.round((input.policy?.conveyanceAllowance ?? 0) * 100);
  const medicalFixedPaise = Math.round((input.policy?.medicalAllowance ?? 0) * 100);
  const pfPct = input.policy?.pfEmployeePercentage ?? 12;
  const esiEnabled = input.policy?.esiEnabled ?? false;
  const esiPct = input.policy?.esiEmployeePercentage ?? 0.75;
  const ptPaise = Math.round((input.policy?.professionalTaxMonthly ?? 200) * 100);
  const tdsPct = input.policy?.tdsPercentage ?? 0;
  const lateDeductPct = input.policy?.lateArrivalDeductionPercentage ?? 0;
  const otMultiplier = input.policy?.overtimeRateMultiplier ?? 1.5;

  const {
    totalCalendarDays,
    totalWeeklyOffs,
    totalWorkingDays,
    presentDays,
    leaveDays,
    totalHolidays,
    halfDays,
    lateDays,
    overtimeMinutes,
  } = input.tracker;

  const payableDays = Number(
    (presentDays + leaveDays + totalHolidays + halfDays * 0.5).toFixed(2)
  );
  const effectiveWorkingDays = Math.max(1, totalCalendarDays - totalWeeklyOffs);
  const proportion = Math.min(
    1,
    Math.max(0, payableDays / effectiveWorkingDays)
  );

  const monthlyBaseCTCPaise = Math.round(input.monthlyBaseCTCRupees * 100);
  const annualCTCPaise = monthlyBaseCTCPaise * 12;
  const segmentCTCPaise = Math.round(annualCTCPaise * proportion);

  // Earnings Breakdown (in Paise)
  const basicPayPaise = Math.round((segmentCTCPaise * (basicPct / 100)) / 12);
  const hraPaise = Math.round(basicPayPaise * (hraPct / 100));
  let specialAllowancePaise = Math.round(specialFixedPaise * proportion);
  const conveyanceAllowancePaise = Math.round(conveyanceFixedPaise * proportion);
  const medicalAllowancePaise = Math.round(medicalFixedPaise * proportion);

  const expectedGrossPaise = Math.round(segmentCTCPaise / 12);
  const currentGrossPaise =
    basicPayPaise +
    hraPaise +
    specialAllowancePaise +
    conveyanceAllowancePaise +
    medicalAllowancePaise;

  if (currentGrossPaise < expectedGrossPaise) {
    specialAllowancePaise += expectedGrossPaise - currentGrossPaise;
  }

  const totalGrossMonthlyPaise =
    basicPayPaise +
    hraPaise +
    specialAllowancePaise +
    conveyanceAllowancePaise +
    medicalAllowancePaise;

  // Statutory & Late Deductions (in Paise — no double deduction for absent/half-day!)
  const pfDeductionPaise = Math.round(basicPayPaise * (pfPct / 100));
  const esiDeductionPaise = esiEnabled
    ? Math.round(totalGrossMonthlyPaise * (esiPct / 100))
    : 0;
  const professionalTaxPaise = totalGrossMonthlyPaise > 0 ? ptPaise : 0;
  const tdsDeductionPaise = Math.round(totalGrossMonthlyPaise * (tdsPct / 100));

  const standardDailyRatePaise =
    (basicPayPaise + hraPaise) / Math.max(1, totalWorkingDays);
  const lateDeductionPaise = Math.round(
    standardDailyRatePaise * (lateDeductPct / 100) * lateDays
  );

  // Overtime Pay (in Paise)
  const hourlyRatePaise = basicPayPaise / Math.max(1, totalWorkingDays) / 8;
  const overtimePayPaise =
    overtimeMinutes > 0
      ? Math.round(hourlyRatePaise * otMultiplier * (overtimeMinutes / 60))
      : 0;

  const totalEarningsPaise = totalGrossMonthlyPaise + overtimePayPaise;
  const totalDeductionsPaise =
    pfDeductionPaise +
    esiDeductionPaise +
    professionalTaxPaise +
    tdsDeductionPaise +
    lateDeductionPaise;
  const netPayPaise = Math.max(0, totalEarningsPaise - totalDeductionsPaise);

  return {
    effectiveWorkingDays,
    payableDays,
    monthlyBaseCTCPaise,
    proportion,
    basicPayPaise,
    hraPaise,
    specialAllowancePaise,
    conveyanceAllowancePaise,
    medicalAllowancePaise,
    overtimePayPaise,
    totalEarningsPaise,
    pfDeductionPaise,
    esiDeductionPaise,
    professionalTaxPaise,
    tdsDeductionPaise,
    lateDeductionPaise,
    totalDeductionsPaise,
    netPayPaise,
  };
}

export async function createSalaryStructureV2(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateSalaryStructureSchema>
) {
  const SalaryStructure = getSalaryStructureModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const code = input.code.toUpperCase();
  const exists = await SalaryStructure.findOne({ tenantId: actor.tenantId, code }).lean();
  if (exists) throw new Error(`Salary structure code ${code} already exists`);

  const structure = await SalaryStructure.create({
    tenantId: actor.tenantId,
    name: input.name,
    code,
    effectiveFrom: input.effectiveFrom,
    basicPercentageOfCTC: input.basicPercentageOfCTC,
    hraPercentageOfBasic: input.hraPercentageOfBasic,
    specialAllowanceAmount: input.specialAllowanceAmount,
    conveyanceAllowance: input.conveyanceAllowance,
    medicalAllowance: input.medicalAllowance,
    pfEmployeePercentage: input.pfEmployeePercentage,
    esiEnabled: input.esiEnabled,
    esiEmployeePercentage: input.esiEmployeePercentage,
    professionalTaxMonthly: input.professionalTaxMonthly,
    tdsPercentage: input.tdsPercentage,
    lateArrivalDeductionPercentage: input.lateArrivalDeductionPercentage,
    overtimeRateMultiplier: input.overtimeRateMultiplier,
    isActive: true,
    createdBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "SalaryStructurePolicyV2",
    resourceId: String(structure._id),
    decision: "ALLOW",
    reason: `Created V2 salary structure ${code}`,
    correlationId,
  });

  return structure;
}

export async function generatePayrollTrackV2ForPeriod(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof GeneratePayrollV2Schema>
) {
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const MonthlyTracker = getMonthlyAttendanceTrackerModel(conn);
  const SalaryStructure = getSalaryStructureModel(conn);
  const PayrollTrackV2 = getPayrollTrackV2Model(conn);
  const AuditEvent = getAuditEventModel(conn);

  const empFilter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
    status: { $ne: "EXITED" },
  };
  if (input.scopeType === "ORGANIZATION" && input.organizationName) {
    empFilter.organizationName = input.organizationName;
  } else if (input.scopeType === "DEPARTMENT" && input.orgUnitId) {
    empFilter.orgUnitId = input.orgUnitId;
  }

  const employees = await HrmsEmployee.find(empFilter).lean();
  if (employees.length === 0) {
    throw new Error("No eligible active employees found for the selected scope");
  }

  const structure = input.salaryStructureId
    ? await SalaryStructure.findOne({
        _id: input.salaryStructureId,
        tenantId: actor.tenantId,
        isActive: true,
      }).lean()
    : await SalaryStructure.findOne({ tenantId: actor.tenantId, isActive: true })
        .sort({ createdAt: -1 })
        .lean();

  const generated: unknown[] = [];
  const skipped: { employeeId: string; reason: string }[] = [];

  for (const emp of employees) {
    // 1. Hard prerequisite: MonthlyAttendanceTracker must exist
    const attendanceTrack = await MonthlyTracker.findOne({
      tenantId: actor.tenantId,
      employeeProfileId: emp._id,
      month: input.payPeriod,
    });

    if (!attendanceTrack) {
      skipped.push({
        employeeId: emp.employeeId,
        reason: "Monthly attendance track not found. Please generate attendance tracker first.",
      });
      continue;
    }

    // 2. Auto-finalization: if DRAFT, promote to FINALIZED
    if (attendanceTrack.status === "DRAFT") {
      attendanceTrack.status = "FINALIZED";
      attendanceTrack.finalizedBy = actor.id as unknown as typeof attendanceTrack.finalizedBy;
      attendanceTrack.finalizedAt = new Date();
      await attendanceTrack.save();
    }

    // 3. Block recalculation if non-DRAFT PayrollTrackV2 already exists
    const existingPayroll = await PayrollTrackV2.findOne({
      tenantId: actor.tenantId,
      employeeProfileId: emp._id,
      payPeriod: input.payPeriod,
    });
    if (existingPayroll && existingPayroll.status !== "DRAFT") {
      skipped.push({
        employeeId: emp.employeeId,
        reason: `Payroll already ${existingPayroll.status} and cannot be recalculated`,
      });
      continue;
    }

    const calc = computePayrollV2FromTracker({
      monthlyBaseCTCRupees: emp.baseSalary ?? 0,
      tracker: attendanceTrack,
      policy: structure ?? undefined,
    });

    const track = await PayrollTrackV2.findOneAndUpdate(
      {
        tenantId: actor.tenantId,
        employeeProfileId: emp._id,
        payPeriod: input.payPeriod,
      },
      {
        $set: {
          userId: emp.userId,
          employeeId: emp.employeeId,
          fullName: emp.fullName,
          designation: emp.designation,
          organizationName: emp.organizationName ?? "",
          orgUnitId: emp.orgUnitId ?? null,
          monthlyAttendanceTrackerId: attendanceTrack._id,
          totalCalendarDays: attendanceTrack.totalCalendarDays,
          totalWeeklyOffs: attendanceTrack.totalWeeklyOffs,
          totalWorkingDays: attendanceTrack.totalWorkingDays,
          presentDays: attendanceTrack.presentDays,
          paidLeaveDays: attendanceTrack.leaveDays,
          holidayDays: attendanceTrack.totalHolidays,
          halfDays: attendanceTrack.halfDays,
          absentDays: attendanceTrack.absentDays,
          lateDays: attendanceTrack.lateDays,
          overtimeMinutes: attendanceTrack.overtimeMinutes,
          ...calc,
          bonusOverridePaise: existingPayroll?.bonusOverridePaise ?? 0,
          penaltyOverridePaise: existingPayroll?.penaltyOverridePaise ?? 0,
          status: "DRAFT",
          createdBy: actor.id,
        },
        $inc: { version: existingPayroll ? 1 : 0 },
      },
      { upsert: true, new: true }
    ).lean();

    generated.push(track);
  }

  if (generated.length === 0 && skipped.length > 0) {
    throw new Error(skipped[0].reason);
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "PayrollTrackV2",
    resourceId: input.payPeriod,
    decision: "ALLOW",
    reason: `Generated V2 payroll tracks for ${input.payPeriod} (${generated.length} generated, ${skipped.length} skipped)`,
    correlationId,
  });

  return { generatedCount: generated.length, skipped, tracks: generated };
}

export async function overridePayrollTrackV2(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  trackId: string,
  input: z.infer<typeof OverridePayrollV2Schema>
) {
  const PayrollTrackV2 = getPayrollTrackV2Model(conn);
  const AuditEvent = getAuditEventModel(conn);

  const track = await PayrollTrackV2.findOne({
    _id: trackId,
    tenantId: actor.tenantId,
  });
  if (!track) throw new Error("Payroll track not found");
  if (track.status !== "DRAFT") {
    throw new Error("Forbidden: overrides are only allowed while status is DRAFT");
  }
  if (track.version !== input.version) {
    throw new Error("Conflict: payroll record was modified by another user (version mismatch)");
  }

  const baseEarnings =
    track.basicPayPaise +
    track.hraPaise +
    track.specialAllowancePaise +
    track.conveyanceAllowancePaise +
    track.medicalAllowancePaise +
    track.overtimePayPaise;

  const baseDeductions =
    track.pfDeductionPaise +
    track.esiDeductionPaise +
    track.professionalTaxPaise +
    track.tdsDeductionPaise +
    track.lateDeductionPaise;

  if (input.bonusOverrideRupees !== undefined) {
    const bonusPaise = Math.round(input.bonusOverrideRupees * 100);
    track.bonusOverridePaise = bonusPaise;
    track.overrideHistory.push({
      field: "bonusOverridePaise",
      amountPaise: bonusPaise,
      reason: input.reason,
      changedBy: actor.id as unknown as typeof track.createdBy,
      changedAt: new Date(),
    });
  }
  if (input.penaltyOverrideRupees !== undefined) {
    const penPaise = Math.round(input.penaltyOverrideRupees * 100);
    track.penaltyOverridePaise = penPaise;
    track.overrideHistory.push({
      field: "penaltyOverridePaise",
      amountPaise: penPaise,
      reason: input.reason,
      changedBy: actor.id as unknown as typeof track.createdBy,
      changedAt: new Date(),
    });
  }

  track.totalEarningsPaise = baseEarnings + track.bonusOverridePaise;
  track.totalDeductionsPaise = baseDeductions + track.penaltyOverridePaise;
  track.netPayPaise = Math.max(
    0,
    track.totalEarningsPaise - track.totalDeductionsPaise
  );
  track.version += 1;
  await track.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "PayrollTrackV2",
    resourceId: String(track._id),
    decision: "ALLOW",
    reason: `Override on ${track.employeeId} (${track.payPeriod}): ${input.reason}`,
    correlationId,
  });

  return track;
}

export async function transitionPayrollTrackV2(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  trackId: string,
  input: z.infer<typeof TransitionPayrollV2Schema>
) {
  const PayrollTrackV2 = getPayrollTrackV2Model(conn);
  const MonthlyTracker = getMonthlyAttendanceTrackerModel(conn);
  const HrmsAttendance = getHrmsAttendanceModel(conn);
  const Payslip = getPayslipModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const track = await PayrollTrackV2.findOne({
    _id: trackId,
    tenantId: actor.tenantId,
  });
  if (!track) throw new Error("Payroll track not found");
  if (track.status === "DISBURSED") {
    throw new Error("Forbidden: disbursed payroll is immutable");
  }
  if (track.version !== input.version) {
    throw new Error("Conflict: payroll record was modified by another user (version mismatch)");
  }

  if (input.action === "SUBMIT") {
    if (track.status !== "DRAFT") {
      throw new Error("Only DRAFT payroll tracks can be submitted");
    }
    track.status = "PENDING_APPROVAL";
  } else if (input.action === "APPROVE") {
    if (track.status !== "PENDING_APPROVAL") {
      throw new Error("Payroll must be PENDING_APPROVAL to approve");
    }
    const mc = assertMakerChecker(actor.id, track.createdBy);
    if (!mc.ok) throw new Error(mc.reason);
    track.status = "APPROVED";
    track.approvedBy = actor.id as unknown as typeof track.approvedBy;
  } else if (input.action === "DISBURSE") {
    if (track.status !== "APPROVED") {
      throw new Error("Payroll must be APPROVED before disbursement");
    }
    const mc = assertMakerChecker(actor.id, track.createdBy);
    if (!mc.ok) throw new Error(mc.reason);

    track.status = "DISBURSED";
    track.disbursedBy = actor.id as unknown as typeof track.disbursedBy;
    track.disbursedAt = new Date();

    const deptDoc = track.orgUnitId
      ? await OrgUnit.findById(track.orgUnitId).select("name").lean()
      : null;

    const toINR = (paise: number) => Math.round(paise / 100);
    const earnings = [
      { code: "BASIC", name: "Basic Pay", amount: toINR(track.basicPayPaise) },
      { code: "HRA", name: "HRA", amount: toINR(track.hraPaise) },
      { code: "SPECIAL", name: "Special Allowance", amount: toINR(track.specialAllowancePaise) },
      ...(track.conveyanceAllowancePaise > 0
        ? [{ code: "CONV", name: "Conveyance", amount: toINR(track.conveyanceAllowancePaise) }]
        : []),
      ...(track.medicalAllowancePaise > 0
        ? [{ code: "MED", name: "Medical", amount: toINR(track.medicalAllowancePaise) }]
        : []),
      ...(track.overtimePayPaise > 0
        ? [{ code: "OT", name: "Overtime Pay", amount: toINR(track.overtimePayPaise) }]
        : []),
      ...(track.bonusOverridePaise > 0
        ? [{ code: "BONUS", name: "Bonus Override", amount: toINR(track.bonusOverridePaise) }]
        : []),
    ];
    const deductions = [
      ...(track.pfDeductionPaise > 0
        ? [{ code: "PF", name: "Provident Fund", amount: toINR(track.pfDeductionPaise) }]
        : []),
      ...(track.esiDeductionPaise > 0
        ? [{ code: "ESI", name: "ESI", amount: toINR(track.esiDeductionPaise) }]
        : []),
      ...(track.professionalTaxPaise > 0
        ? [{ code: "PT", name: "Professional Tax", amount: toINR(track.professionalTaxPaise) }]
        : []),
      ...(track.tdsDeductionPaise > 0
        ? [{ code: "TDS", name: "TDS", amount: toINR(track.tdsDeductionPaise) }]
        : []),
      ...(track.lateDeductionPaise > 0
        ? [{ code: "LATE", name: "Late Penalty", amount: toINR(track.lateDeductionPaise) }]
        : []),
      ...(track.penaltyOverridePaise > 0
        ? [{ code: "PEN", name: "Penalty Override", amount: toINR(track.penaltyOverridePaise) }]
        : []),
    ];

    await Promise.all([
      Payslip.updateOne(
        { tenantId: actor.tenantId, payrollTrackId: track._id },
        {
          $setOnInsert: {
            tenantId: actor.tenantId,
            payrollTrackId: track._id,
            employeeProfileId: track.employeeProfileId,
            userId: track.userId,
            employeeId: track.employeeId,
            fullName: track.fullName,
            designation: track.designation,
            departmentName: deptDoc?.name ?? "",
            organizationName: track.organizationName ?? "",
            payPeriod: track.payPeriod,
            paidDays: track.payableDays,
            unpaidDays: Math.max(
              0,
              Number((track.effectiveWorkingDays - track.payableDays).toFixed(2))
            ),
            earnings,
            deductions,
            grossSalary: toINR(track.totalEarningsPaise),
            totalDeductions: toINR(track.totalDeductionsPaise),
            netSalary: toINR(track.netPayPaise),
            paymentStatus: "PAID",
            releasedAt: new Date(),
          },
        },
        { upsert: true }
      ),
      MonthlyTracker.updateOne(
        { _id: track.monthlyAttendanceTrackerId },
        {
          $set: {
            status: "LOCKED",
            lockedBy: actor.id,
            lockedAt: new Date(),
          },
        }
      ),
      HrmsAttendance.updateMany(
        {
          tenantId: actor.tenantId,
          employeeProfileId: track.employeeProfileId,
          attendanceDate: { $regex: `^${track.payPeriod}` },
        },
        { $set: { isLocked: true } }
      ),
    ]);
  }

  track.version += 1;
  await track.save();

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.action === "SUBMIT" ? "update" : "pay",
    resourceType: "PayrollTrackV2",
    resourceId: String(track._id),
    decision: "ALLOW",
    reason: `PayrollTrackV2 ${track.employeeId} (${track.payPeriod}) -> ${track.status}`,
    correlationId,
  });

  return track;
}

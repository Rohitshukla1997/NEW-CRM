import { z } from "zod";
import { ATTENDANCE_STATUSES } from "@/models/hrms/Attendance";

const DateRegex = /^\d{4}-\d{2}-\d{2}$/;
const TimeRegex = /^(\d{2}:\d{2})?$/;

export const MarkAttendanceSchema = z.object({
  employeeProfileId: z.string().min(1, "Employee profile is required"),
  attendanceDate: z.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  status: z.enum(ATTENDANCE_STATUSES),
  scheduledCheckIn: z.string().regex(TimeRegex).optional().default("09:30"),
  scheduledCheckOut: z.string().regex(TimeRegex).optional().default("18:30"),
  actualCheckIn: z.string().regex(TimeRegex).optional().default(""),
  actualCheckOut: z.string().regex(TimeRegex).optional().default(""),
  breakMinutes: z.coerce.number().min(0).max(240).optional().default(60),
  correctionReason: z.string().trim().optional().default("Manual attendance mark"),
});

export const BulkAttendanceSchema = z.object({
  employeeProfileIds: z.array(z.string().min(1)).min(1, "Select at least one employee"),
  attendanceDate: z.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  status: z.enum(ATTENDANCE_STATUSES),
  actualCheckIn: z.string().regex(TimeRegex).optional().default("09:30"),
  actualCheckOut: z.string().regex(TimeRegex).optional().default("18:30"),
  reason: z.string().trim().optional().default("Bulk attendance mark"),
});

export const CsvImportRowSchema = z.object({
  employeeId: z.string().min(1),
  attendanceDate: z.string().regex(DateRegex),
  status: z.enum(ATTENDANCE_STATUSES),
  actualCheckIn: z.string().regex(TimeRegex).optional().default(""),
  actualCheckOut: z.string().regex(TimeRegex).optional().default(""),
  reason: z.string().trim().optional().default("CSV import"),
});

export const CsvAttendanceImportSchema = z.object({
  rows: z.array(CsvImportRowSchema).min(1, "At least one row is required").max(500),
});

export const CreateCorrectionSchema = z.object({
  employeeProfileId: z.string().min(1).optional(),
  attendanceDate: z.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  requestedStatus: z.enum(ATTENDANCE_STATUSES),
  requestedCheckIn: z.string().regex(TimeRegex).optional().default(""),
  requestedCheckOut: z.string().regex(TimeRegex).optional().default(""),
  reason: z.string().min(3, "Reason is required").trim(),
});

export const ReviewCorrectionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewComment: z.string().trim().optional().default(""),
});

export const ManualAttendanceMarkSchema = z.object({
  employeeProfileId: z.string().min(1, "Employee profile is required"),
  attendanceDate: z.string().regex(DateRegex, "Date must be YYYY-MM-DD").optional(),
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY", "LATE", "WFH"]),
  withSelfie: z.boolean().default(false),
  profileImgUrl: z.string().optional().default(""),
  startLat: z.number().nullable().optional(),
  startLong: z.number().nullable().optional(),
  locationAddress: z.string().trim().optional().default(""),
  reason: z.string().trim().optional().default("Manual attendance"),
});

export const ToggleAttendanceSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  actualCheckOut: z.string().regex(TimeRegex).optional(),
  endLat: z.number().nullable().optional(),
  endLong: z.number().nullable().optional(),
  checkOutLocationAddress: z.string().trim().optional(),
  reason: z.string().trim().optional().default("Status updated"),
});

export const CreateAttendancePolicySchema = z.object({
  name: z.string().min(2, "Policy name is required").trim(),
  policyType: z.enum(["SHIFT_WISE", "FLEXIBLE"]).default("SHIFT_WISE"),
  scopeLevel: z
    .enum(["DEPARTMENT", "ORGANIZATION", "TENANT_DEFAULT"])
    .default("ORGANIZATION"),
  organizationName: z.string().trim().optional().default(""),
  orgUnitId: z.string().optional().nullable(),
  checkInTime: z.string().regex(/^\d{2}:\d{2}$/, "Check-in must be HH:MM"),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}$/, "Check-out must be HH:MM"),
  requiredDailyHours: z.coerce.number().min(1).max(24).default(8),
  breakMinutes: z.coerce.number().min(0).max(240).default(60),
  maxLateInMinutes: z.coerce.number().min(0).max(240).default(15),
  halfDayAfterMinutes: z.coerce.number().min(0).max(480).default(120),
  absentAfterMinutes: z.coerce.number().min(0).max(720).default(0),
  isOvertimeEnabled: z.boolean().default(true),
  otThresholdMinutes: z.coerce.number().min(0).max(300).default(60),
  autoCheckoutBufferMinutes: z.coerce.number().min(0).max(720).default(240),
});

export const TransitionMonthlyTrackerSchema = z.object({
  action: z.enum(["FINALIZE", "LOCK"]),
});

export const AssignRosterPolicySchema = z.object({
  employeeProfileIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one employee"),
  attendancePolicyId: z.string().min(1, "Select an Attendance Policy / Shift"),
  effectiveFrom: z.string().regex(DateRegex, "Effective from must be YYYY-MM-DD"),
  effectiveTo: z
    .string()
    .regex(DateRegex, "Effective to must be YYYY-MM-DD")
    .optional()
    .nullable()
    .or(z.literal("")),
});


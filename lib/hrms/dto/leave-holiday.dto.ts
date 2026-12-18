import { z } from "zod";
import { HOLIDAY_TYPES } from "@/models/hrms/LeaveHoliday";

const DateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const CreateLeaveTypeSchema = z.object({
  code: z.string().min(2).max(20).trim(),
  name: z.string().min(2).trim(),
  isPaid: z.boolean().default(true),
  allowHalfDay: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
});

export const CreateLeavePolicySchema = z.object({
  name: z.string().min(2).trim(),
  scopeLevel: z
    .enum(["EMPLOYEE", "DEPARTMENT", "ORGANIZATION", "TENANT_DEFAULT"])
    .default("TENANT_DEFAULT"),
  employeeProfileId: z.string().optional().nullable(),
  organizationName: z.string().trim().optional().default(""),
  orgUnitId: z.string().optional().nullable(),
  leaveTypeCode: z.string().min(2).trim(),
  annualEntitlement: z.coerce.number().min(0).max(365),
  accrualFrequency: z.enum(["ANNUAL", "MONTHLY", "QUARTERLY"]).default("ANNUAL"),
  maxCarryForward: z.coerce.number().min(0).max(365).default(0),
  encashmentAllowed: z.boolean().default(false),
  probationEligible: z.boolean().default(false),
  minNoticeDays: z.coerce.number().min(0).max(90).default(0),
  maxConsecutiveDays: z.coerce.number().min(1).max(365).default(30),
  allowHalfDay: z.boolean().default(true),
  documentRequiredAfterDays: z.coerce.number().min(0).max(90).default(0),
  effectiveFrom: z.string().regex(DateRegex),
  effectiveUntil: z.string().optional().default(""),
  reason: z.string().trim().optional().default("Initial policy configuration"),
});

export const ApplyLeaveSchema = z.object({
  employeeProfileId: z.string().optional(),
  leaveTypeCode: z.string().min(2).trim(),
  startDate: z.string().regex(DateRegex, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(DateRegex, "End date must be YYYY-MM-DD"),
  isHalfDay: z.boolean().default(false),
  halfDaySession: z
    .enum(["", "FIRST_HALF", "SECOND_HALF"])
    .optional()
    .default(""),
  reason: z.string().min(3, "Leave reason is required").trim(),
  documentUrl: z.string().trim().optional().default(""),
});

export const ReviewLeaveSchema = z.object({
  action: z.enum([
    "APPROVED",
    "REJECTED",
    "CLARIFICATION_REQUIRED",
    "CANCELLED",
  ]),
  comment: z.string().trim().optional().default(""),
});

export const CreateHolidaySchema = z.object({
  name: z.string().min(2).trim(),
  holidayDate: z.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  holidayType: z.enum(HOLIDAY_TYPES).default("PUBLIC"),
  description: z.string().trim().optional().default(""),
  scopeType: z.enum(["TENANT", "ORGANIZATION", "DEPARTMENT"]).default("TENANT"),
  organizationName: z.string().trim().optional().default(""),
  orgUnitId: z.string().optional().nullable(),
  branch: z.string().trim().optional().default(""),
  isPaidHoliday: z.boolean().default(true),
  isOptional: z.boolean().default(false),
});

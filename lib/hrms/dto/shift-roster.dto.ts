import { z } from "zod";

const TimeRegex = /^\d{2}:\d{2}$/;
const DateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const CreateShiftSchema = z.object({
  name: z.string().min(2, "Shift name is required").trim(),
  code: z.string().min(2, "Shift code is required").max(20).trim(),
  startTime: z.string().regex(TimeRegex, "Start time must be HH:MM"),
  endTime: z.string().regex(TimeRegex, "End time must be HH:MM"),
  breakMinutes: z.coerce.number().min(0).max(240).default(60),
  graceMinutes: z.coerce.number().min(0).max(120).default(10),
  overtimeEnabled: z.boolean().default(true),
  overtimeThresholdMinutes: z.coerce.number().min(0).max(240).default(30),
  weeklyOffDays: z.array(z.number().int().min(0).max(6)).default([0]),
  isNightShift: z.boolean().default(false),
});

export const UpdateShiftSchema = CreateShiftSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CreateRosterSchema = z.object({
  title: z.string().min(2, "Roster title is required").trim(),
  scopeType: z
    .enum(["ORGANIZATION", "DEPARTMENT", "TEAM", "EMPLOYEE"])
    .default("DEPARTMENT"),
  organizationName: z.string().trim().optional().default(""),
  orgUnitId: z.string().optional().nullable(),
  teamName: z.string().trim().optional().default(""),
  startDate: z.string().regex(DateRegex, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(DateRegex, "End date must be YYYY-MM-DD"),
  notes: z.string().trim().optional().default(""),
  shiftId: z.string().optional(),
  employeeProfileIds: z.array(z.string()).optional(),
});

export const DuplicateRosterSchema = z.object({
  sourceRosterId: z.string().min(1),
  title: z.string().min(2).trim(),
  startDate: z.string().regex(DateRegex),
  endDate: z.string().regex(DateRegex),
});

export const AssignShiftSchema = z.object({
  rosterId: z.string().optional().nullable(),
  employeeProfileIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one employee"),
  shiftId: z.string().min(1, "Shift is required"),
  startDate: z.string().regex(DateRegex),
  endDate: z.string().regex(DateRegex),
  isHolidayShift: z.boolean().default(false),
  minRestMinutes: z.coerce.number().min(0).max(1440).default(600),
  maxWeeklyMinutes: z.coerce.number().min(60).max(6000).default(2880),
  setAsDefaultShift: z.boolean().default(false),
});

export const PublishRosterSchema = z.object({
  action: z.enum(["SUBMIT", "APPROVE_PUBLISH", "ARCHIVE"]),
});

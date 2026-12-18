import { z } from "zod";

const PeriodRegex = /^\d{4}-\d{2}$/;
const DateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const CreateSalaryStructureSchema = z.object({
  name: z.string().min(2).trim(),
  code: z.string().min(2).max(20).trim(),
  effectiveFrom: z.string().regex(DateRegex),
  basicPercentageOfCTC: z.coerce.number().min(1).max(100).default(50),
  hraPercentageOfBasic: z.coerce.number().min(0).max(100).default(20),
  specialAllowanceAmount: z.coerce.number().min(0).default(0),
  conveyanceAllowance: z.coerce.number().min(0).default(0),
  medicalAllowance: z.coerce.number().min(0).default(0),
  pfEmployeePercentage: z.coerce.number().min(0).max(100).default(12),
  esiEnabled: z.boolean().default(false),
  esiEmployeePercentage: z.coerce.number().min(0).max(100).default(0.75),
  professionalTaxMonthly: z.coerce.number().min(0).default(200),
  tdsPercentage: z.coerce.number().min(0).max(100).default(0),
  lateArrivalDeductionPercentage: z.coerce.number().min(0).max(100).default(0),
  overtimeRateMultiplier: z.coerce.number().min(1).max(5).default(1.5),
});

export const GeneratePayrollV2Schema = z.object({
  payPeriod: z.string().regex(PeriodRegex, "Pay period must be YYYY-MM"),
  scopeType: z.enum(["TENANT", "ORGANIZATION", "DEPARTMENT"]).default("TENANT"),
  organizationName: z.string().trim().optional().default(""),
  orgUnitId: z.string().optional().nullable(),
  salaryStructureId: z.string().optional().nullable(),
});

export const OverridePayrollV2Schema = z.object({
  version: z.coerce.number().int().min(1),
  bonusOverrideRupees: z.coerce.number().min(0).optional(),
  penaltyOverrideRupees: z.coerce.number().min(0).optional(),
  reason: z.string().min(3, "Audit reason is required for overrides").trim(),
});

export const TransitionPayrollV2Schema = z.object({
  version: z.coerce.number().int().min(1),
  action: z.enum(["SUBMIT", "APPROVE", "DISBURSE"]),
});

import { z } from "zod";

export const EMPLOYMENT_TYPES = [
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERN",
] as const;

export const EMPLOYEE_STATUSES = [
  "ACTIVE",
  "PROBATION",
  "ON_LEAVE",
  "NOTICE",
  "EXITED",
] as const;

export const CreateEmployeeSchema = z.object({
  userId: z.string().min(1).optional(),
  employeeId: z.string().trim().optional(),
  fullName: z.string().min(2, "Full name is required").trim(),
  email: z.string().email("Valid official email is required"),
  mobile: z.string().trim().optional().default(""),
  password: z.string().min(6, "Password must be at least 6 characters").optional(),
  dob: z.string().trim().optional().default(""),
  gender: z.string().trim().optional().default(""),
  joiningDate: z.string().trim().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).default("FULL_TIME"),
  status: z.enum(EMPLOYEE_STATUSES).default("ACTIVE"),
  designation: z.string().min(2, "Designation is required").trim(),
  position: z.string().trim().optional().default(""),
  tier: z.enum(["MANAGER", "TEAM_LEAD", "STAFF"]).default("STAFF"),
  orgUnitId: z.string().optional().nullable(),
  branch: z.string().trim().optional().default(""),
  teamName: z.string().trim().optional().default(""),
  reportingTo: z.string().optional().nullable(),
  baseSalary: z.coerce.number().min(0).default(50000),
  bankDetails: z
    .object({
      bankName: z.string().optional().default(""),
      accountHolder: z.string().optional().default(""),
      accountNumber: z.string().optional().default(""),
      ifsc: z.string().optional().default(""),
    })
    .optional(),
  emergencyContact: z
    .object({
      name: z.string().optional().default(""),
      relation: z.string().optional().default(""),
      phone: z.string().optional().default(""),
    })
    .optional(),
});

export const UpdateEmployeeSchema = z.object({
  fullName: z.string().min(2).trim().optional(),
  mobile: z.string().trim().optional(),
  dob: z.string().trim().optional(),
  gender: z.string().trim().optional(),
  joiningDate: z.string().trim().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
  designation: z.string().min(2).trim().optional(),
  position: z.string().trim().optional(),
  branch: z.string().trim().optional(),
  teamName: z.string().trim().optional(),
  baseSalary: z.coerce.number().min(0).optional(),
  bankDetails: z
    .object({
      bankName: z.string().optional(),
      accountHolder: z.string().optional(),
      accountNumber: z.string().optional(),
      ifsc: z.string().optional(),
    })
    .optional(),
  emergencyContact: z
    .object({
      name: z.string().optional(),
      relation: z.string().optional(),
      phone: z.string().optional(),
    })
    .optional(),
});

export const TransferEmployeeSchema = z.object({
  changeType: z.enum([
    "TRANSFER",
    "PROMOTION",
    "MANAGER_CHANGE",
    "OFFBOARDING",
  ]),
  orgUnitId: z.string().optional().nullable(),
  branch: z.string().trim().optional(),
  teamName: z.string().trim().optional(),
  designation: z.string().min(2).trim().optional(),
  reportingTo: z.string().optional().nullable(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
  effectiveFrom: z.string().min(8),
  reason: z.string().min(2, "Reason is required").trim(),
});

export const CreateDocumentSchema = z.object({
  title: z.string().min(2, "Document title is required").trim(),
  category: z
    .enum(["ID_PROOF", "OFFER_LETTER", "CONTRACT", "TAX", "OTHER"])
    .default("OTHER"),
  fileUrl: z.string().min(4, "File URL is required").trim(),
});

import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ILeaveType {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  code: string;
  name: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  requiresDocument: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const LeaveTypeSchema = new Schema<ILeaveType>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    isPaid: { type: Boolean, default: true },
    allowHalfDay: { type: Boolean, default: true },
    requiresDocument: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

LeaveTypeSchema.index({ tenantId: 1, code: 1 }, { unique: true });

export function getLeaveTypeModel(conn: Connection): Model<ILeaveType> {
  return (
    (conn.models.HrmsLeaveType as Model<ILeaveType>) ||
    conn.model<ILeaveType>("HrmsLeaveType", LeaveTypeSchema)
  );
}

export type PolicyScopeLevel =
  | "EMPLOYEE"
  | "DEPARTMENT"
  | "ORGANIZATION"
  | "TENANT_DEFAULT";

export interface ILeavePolicy {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  scopeLevel: PolicyScopeLevel;
  employeeProfileId?: Types.ObjectId | null;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  leaveTypeCode: string;
  annualEntitlement: number;
  accrualFrequency: "ANNUAL" | "MONTHLY" | "QUARTERLY";
  maxCarryForward: number;
  encashmentAllowed: boolean;
  probationEligible: boolean;
  minNoticeDays: number;
  maxConsecutiveDays: number;
  allowHalfDay: boolean;
  documentRequiredAfterDays: number;
  effectiveFrom: string;
  effectiveUntil?: string;
  status: "ACTIVE" | "INACTIVE";
  version: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const LeavePolicySchema = new Schema<ILeavePolicy>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    scopeLevel: {
      type: String,
      enum: ["EMPLOYEE", "DEPARTMENT", "ORGANIZATION", "TENANT_DEFAULT"],
      default: "TENANT_DEFAULT",
    },
    employeeProfileId: { type: Schema.Types.ObjectId, ref: "HrmsEmployee", default: null },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    leaveTypeCode: { type: String, required: true, uppercase: true, trim: true },
    annualEntitlement: { type: Number, required: true, min: 0 },
    accrualFrequency: {
      type: String,
      enum: ["ANNUAL", "MONTHLY", "QUARTERLY"],
      default: "ANNUAL",
    },
    maxCarryForward: { type: Number, default: 0, min: 0 },
    encashmentAllowed: { type: Boolean, default: false },
    probationEligible: { type: Boolean, default: false },
    minNoticeDays: { type: Number, default: 0, min: 0 },
    maxConsecutiveDays: { type: Number, default: 30, min: 1 },
    allowHalfDay: { type: Boolean, default: true },
    documentRequiredAfterDays: { type: Number, default: 0, min: 0 },
    effectiveFrom: { type: String, required: true },
    effectiveUntil: { type: String, default: "" },
    status: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" },
    version: { type: Number, default: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

LeavePolicySchema.index({ tenantId: 1, leaveTypeCode: 1, scopeLevel: 1, status: 1 });

export function getLeavePolicyModel(conn: Connection): Model<ILeavePolicy> {
  return (
    (conn.models.HrmsLeavePolicy as Model<ILeavePolicy>) ||
    conn.model<ILeavePolicy>("HrmsLeavePolicy", LeavePolicySchema)
  );
}

export interface ILeavePolicyVersion {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  policyId: Types.ObjectId;
  version: number;
  snapshot: Record<string, unknown>;
  changedBy?: Types.ObjectId | null;
  reason: string;
  createdAt: Date;
}

const LeavePolicyVersionSchema = new Schema<ILeavePolicyVersion>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    policyId: { type: Schema.Types.ObjectId, ref: "HrmsLeavePolicy", required: true, index: true },
    version: { type: Number, required: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reason: { type: String, default: "Policy saved" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getLeavePolicyVersionModel(
  conn: Connection
): Model<ILeavePolicyVersion> {
  return (
    (conn.models.HrmsLeavePolicyVersion as Model<ILeavePolicyVersion>) ||
    conn.model<ILeavePolicyVersion>(
      "HrmsLeavePolicyVersion",
      LeavePolicyVersionSchema
    )
  );
}

export interface ILeaveBalance {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  leaveTypeCode: string;
  year: number;
  openingBalance: number;
  accrued: number;
  used: number;
  pending: number;
  encashed: number;
  expired: number;
  closingBalance: number;
  updatedAt: Date;
}

const LeaveBalanceSchema = new Schema<ILeaveBalance>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    leaveTypeCode: { type: String, required: true, uppercase: true, trim: true },
    year: { type: Number, required: true },
    openingBalance: { type: Number, default: 0 },
    accrued: { type: Number, default: 0 },
    used: { type: Number, default: 0 },
    pending: { type: Number, default: 0 },
    encashed: { type: Number, default: 0 },
    expired: { type: Number, default: 0 },
    closingBalance: { type: Number, default: 0 },
  },
  { timestamps: true }
);

LeaveBalanceSchema.index(
  { tenantId: 1, employeeProfileId: 1, leaveTypeCode: 1, year: 1 },
  { unique: true }
);

export function getLeaveBalanceModel(conn: Connection): Model<ILeaveBalance> {
  return (
    (conn.models.HrmsLeaveBalance as Model<ILeaveBalance>) ||
    conn.model<ILeaveBalance>("HrmsLeaveBalance", LeaveBalanceSchema)
  );
}

export interface ILeaveApplication {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  leaveTypeCode: string;
  leaveTypeName: string;
  isPaid: boolean;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDaySession: "" | "FIRST_HALF" | "SECOND_HALF";
  totalDays: number;
  reason: string;
  documentUrl?: string;
  policyVersionSnapshot?: Record<string, unknown> | null;
  status:
    | "PENDING"
    | "CLARIFICATION_REQUIRED"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED";
  appliedBy: Types.ObjectId;
  reviewedBy?: Types.ObjectId | null;
  approvalHistory: {
    action: string;
    actorId: Types.ObjectId;
    comment?: string;
    timestamp: Date;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const LeaveApplicationSchema = new Schema<ILeaveApplication>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    leaveTypeCode: { type: String, required: true, uppercase: true },
    leaveTypeName: { type: String, required: true },
    isPaid: { type: Boolean, default: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    isHalfDay: { type: Boolean, default: false },
    halfDaySession: {
      type: String,
      enum: ["", "FIRST_HALF", "SECOND_HALF"],
      default: "",
    },
    totalDays: { type: Number, required: true, min: 0.5 },
    reason: { type: String, required: true, trim: true },
    documentUrl: { type: String, default: "" },
    policyVersionSnapshot: { type: Schema.Types.Mixed, default: null },
    status: {
      type: String,
      enum: [
        "PENDING",
        "CLARIFICATION_REQUIRED",
        "APPROVED",
        "REJECTED",
        "CANCELLED",
      ],
      default: "PENDING",
      index: true,
    },
    appliedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvalHistory: {
      type: [
        {
          action: { type: String, required: true },
          actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          comment: { type: String, default: "" },
          timestamp: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

LeaveApplicationSchema.index({ tenantId: 1, status: 1, startDate: 1 });

export function getLeaveApplicationModel(
  conn: Connection
): Model<ILeaveApplication> {
  return (
    (conn.models.HrmsLeaveApplication as Model<ILeaveApplication>) ||
    conn.model<ILeaveApplication>(
      "HrmsLeaveApplication",
      LeaveApplicationSchema
    )
  );
}

export const HOLIDAY_TYPES = [
  "NATIONAL",
  "PUBLIC",
  "FESTIVAL",
  "REGIONAL",
  "ORGANIZATION",
  "DEPARTMENT",
  "OPTIONAL",
] as const;

export interface IHoliday {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  holidayDate: string; // YYYY-MM-DD
  year: number;
  holidayType: (typeof HOLIDAY_TYPES)[number];
  description?: string;
  scopeType: "TENANT" | "ORGANIZATION" | "DEPARTMENT";
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  branch?: string;
  isPaidHoliday: boolean;
  isOptional: boolean;
  status: "DRAFT" | "PUBLISHED";
  createdBy?: Types.ObjectId | null;
  publishedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const HolidaySchema = new Schema<IHoliday>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    holidayDate: { type: String, required: true, index: true },
    year: { type: Number, required: true, index: true },
    holidayType: { type: String, enum: HOLIDAY_TYPES, default: "PUBLIC" },
    description: { type: String, default: "" },
    scopeType: {
      type: String,
      enum: ["TENANT", "ORGANIZATION", "DEPARTMENT"],
      default: "TENANT",
    },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    branch: { type: String, default: "" },
    isPaidHoliday: { type: Boolean, default: true },
    isOptional: { type: Boolean, default: false },
    status: { type: String, enum: ["DRAFT", "PUBLISHED"], default: "DRAFT" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    publishedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

HolidaySchema.index(
  { tenantId: 1, holidayDate: 1, scopeType: 1, organizationName: 1, orgUnitId: 1 },
  { unique: true }
);

export function getHolidayModel(conn: Connection): Model<IHoliday> {
  return (
    (conn.models.HrmsHoliday as Model<IHoliday>) ||
    conn.model<IHoliday>("HrmsHoliday", HolidaySchema)
  );
}

import { Schema, type Connection, type Model, type Types } from "mongoose";

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "ABSENT",
  "HALF_DAY",
  "LATE",
  "EARLY_DEPARTURE",
  "ON_LEAVE",
  "WEEKLY_OFF",
  "HOLIDAY",
  "WFH",
  "HOLIDAY_WORKING",
  "COMP_OFF",
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export type AttendanceSource =
  | "MANUAL"
  | "BULK"
  | "CSV_IMPORT"
  | "SELF_CHECKIN"
  | "LEAVE_SYNC"
  | "HOLIDAY_SYNC";

export interface IAttendanceHistoryEntry {
  previousStatus?: string;
  newStatus: string;
  previousCheckIn?: string;
  newCheckIn?: string;
  previousCheckOut?: string;
  newCheckOut?: string;
  reason: string;
  changedBy: Types.ObjectId;
  changedAt: Date;
}

export interface IHrmsAttendance {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  attendanceDate: string; // YYYY-MM-DD
  shiftId?: Types.ObjectId | null;
  scheduledCheckIn: string;
  scheduledCheckOut: string;
  actualCheckIn: string;
  actualCheckOut: string;
  breakMinutes: number;
  totalWorkingMinutes: number;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  overtimeMinutes: number;
  status: AttendanceStatus;
  source: AttendanceSource;
  markedBy?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  correctionReason?: string;
  profileImgUrl?: string;
  startLat?: number | null;
  startLong?: number | null;
  endLat?: number | null;
  endLong?: number | null;
  locationAddress?: string;
  checkOutLocationAddress?: string;
  isLateIn: boolean;
  isHalfDay: boolean;
  attendanceByAdmin: boolean;
  checkoutType: "" | "MANUAL" | "SELF" | "AUTO_CHECKOUT";
  isLocked: boolean;
  history: IAttendanceHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceHistorySchema = new Schema<IAttendanceHistoryEntry>(
  {
    previousStatus: { type: String, default: "" },
    newStatus: { type: String, required: true },
    previousCheckIn: { type: String, default: "" },
    newCheckIn: { type: String, default: "" },
    previousCheckOut: { type: String, default: "" },
    newCheckOut: { type: String, default: "" },
    reason: { type: String, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    changedAt: { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const HrmsAttendanceSchema = new Schema<IHrmsAttendance>(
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
    attendanceDate: { type: String, required: true, index: true },
    shiftId: { type: Schema.Types.ObjectId, default: null },
    scheduledCheckIn: { type: String, default: "09:30" },
    scheduledCheckOut: { type: String, default: "18:30" },
    actualCheckIn: { type: String, default: "" },
    actualCheckOut: { type: String, default: "" },
    breakMinutes: { type: Number, default: 60, min: 0 },
    totalWorkingMinutes: { type: Number, default: 0, min: 0 },
    lateMinutes: { type: Number, default: 0, min: 0 },
    earlyDepartureMinutes: { type: Number, default: 0, min: 0 },
    overtimeMinutes: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ATTENDANCE_STATUSES,
      default: "PRESENT",
    },
    source: {
      type: String,
      enum: ["MANUAL", "BULK", "CSV_IMPORT", "SELF_CHECKIN", "LEAVE_SYNC", "HOLIDAY_SYNC"],
      default: "MANUAL",
    },
    markedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    correctionReason: { type: String, default: "" },
    profileImgUrl: { type: String, default: "" },
    startLat: { type: Number, default: null },
    startLong: { type: Number, default: null },
    endLat: { type: Number, default: null },
    endLong: { type: Number, default: null },
    locationAddress: { type: String, default: "" },
    checkOutLocationAddress: { type: String, default: "" },
    isLateIn: { type: Boolean, default: false },
    isHalfDay: { type: Boolean, default: false },
    attendanceByAdmin: { type: Boolean, default: false },
    checkoutType: {
      type: String,
      enum: ["", "MANUAL", "SELF", "AUTO_CHECKOUT"],
      default: "",
    },
    isLocked: { type: Boolean, default: false },
    history: { type: [AttendanceHistorySchema], default: [] },
  },
  { timestamps: true }
);

HrmsAttendanceSchema.index(
  { tenantId: 1, employeeProfileId: 1, attendanceDate: 1 },
  { unique: true }
);
HrmsAttendanceSchema.index({ tenantId: 1, attendanceDate: 1, status: 1 });
HrmsAttendanceSchema.index({ tenantId: 1, orgUnitId: 1, attendanceDate: 1 });

export function getHrmsAttendanceModel(conn: Connection): Model<IHrmsAttendance> {
  return (
    (conn.models.HrmsAttendance as Model<IHrmsAttendance>) ||
    conn.model<IHrmsAttendance>("HrmsAttendance", HrmsAttendanceSchema)
  );
}

export interface IAttendanceCorrection {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  attendanceId?: Types.ObjectId | null;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  attendanceDate: string;
  requestedStatus: AttendanceStatus;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedBy: Types.ObjectId;
  reviewedBy?: Types.ObjectId | null;
  reviewComment?: string;
  reviewedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceCorrectionSchema = new Schema<IAttendanceCorrection>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    attendanceId: { type: Schema.Types.ObjectId, ref: "HrmsAttendance", default: null },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    attendanceDate: { type: String, required: true },
    requestedStatus: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    requestedCheckIn: { type: String, default: "" },
    requestedCheckOut: { type: String, default: "" },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED"],
      default: "PENDING",
      index: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewComment: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

AttendanceCorrectionSchema.index({ tenantId: 1, status: 1, createdAt: -1 });

export function getAttendanceCorrectionModel(
  conn: Connection
): Model<IAttendanceCorrection> {
  return (
    (conn.models.AttendanceCorrection as Model<IAttendanceCorrection>) ||
    conn.model<IAttendanceCorrection>(
      "AttendanceCorrection",
      AttendanceCorrectionSchema
    )
  );
}

export type AttendancePolicyScope =
  | "DEPARTMENT"
  | "ORGANIZATION"
  | "TENANT_DEFAULT";

export interface IAttendancePolicy {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  policyType: "SHIFT_WISE" | "FLEXIBLE";
  scopeLevel: AttendancePolicyScope;
  organizationName: string;
  orgUnitId?: Types.ObjectId | null;
  checkInTime: string; // HH:mm
  checkOutTime: string; // HH:mm
  requiredDailyHours: number;
  breakMinutes: number;
  maxLateInMinutes: number;
  halfDayAfterMinutes: number;
  absentAfterMinutes: number;
  isOvertimeEnabled: boolean;
  otThresholdMinutes: number;
  autoCheckoutBufferMinutes: number;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttendancePolicySchema = new Schema<IAttendancePolicy>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    policyType: {
      type: String,
      enum: ["SHIFT_WISE", "FLEXIBLE"],
      default: "SHIFT_WISE",
    },
    scopeLevel: {
      type: String,
      enum: ["DEPARTMENT", "ORGANIZATION", "TENANT_DEFAULT"],
      default: "ORGANIZATION",
    },
    organizationName: { type: String, default: "", trim: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    checkInTime: { type: String, required: true, default: "09:30" },
    checkOutTime: { type: String, required: true, default: "18:30" },
    requiredDailyHours: { type: Number, default: 8, min: 1, max: 24 },
    breakMinutes: { type: Number, default: 60, min: 0 },
    maxLateInMinutes: { type: Number, default: 15, min: 0 },
    halfDayAfterMinutes: { type: Number, default: 120, min: 0 },
    absentAfterMinutes: { type: Number, default: 0, min: 0 },
    isOvertimeEnabled: { type: Boolean, default: true },
    otThresholdMinutes: { type: Number, default: 60, min: 0 },
    autoCheckoutBufferMinutes: { type: Number, default: 240, min: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

AttendancePolicySchema.index({ tenantId: 1, scopeLevel: 1, isActive: 1 });

export function getAttendancePolicyModel(
  conn: Connection
): Model<IAttendancePolicy> {
  return (
    (conn.models.HrmsAttendancePolicy as Model<IAttendancePolicy>) ||
    conn.model<IAttendancePolicy>("HrmsAttendancePolicy", AttendancePolicySchema)
  );
}

export type MonthlyTrackerStatus = "DRAFT" | "FINALIZED" | "LOCKED";

export interface IMonthlyAttendanceTracker {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  organizationName: string;
  orgUnitId?: Types.ObjectId | null;
  month: string; // YYYY-MM
  totalCalendarDays: number;
  totalHolidays: number;
  totalWeeklyOffs: number;
  totalWorkingDays: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  totalWorkedMinutes: number;
  overtimeMinutes: number;
  status: MonthlyTrackerStatus;
  finalizedBy?: Types.ObjectId | null;
  finalizedAt?: Date | null;
  lockedBy?: Types.ObjectId | null;
  lockedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const MonthlyAttendanceTrackerSchema = new Schema<IMonthlyAttendanceTracker>(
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
    month: { type: String, required: true, index: true },
    totalCalendarDays: { type: Number, default: 30 },
    totalHolidays: { type: Number, default: 0 },
    totalWeeklyOffs: { type: Number, default: 4 },
    totalWorkingDays: { type: Number, default: 26 },
    presentDays: { type: Number, default: 0 },
    lateDays: { type: Number, default: 0 },
    halfDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    leaveDays: { type: Number, default: 0 },
    totalWorkedMinutes: { type: Number, default: 0 },
    overtimeMinutes: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["DRAFT", "FINALIZED", "LOCKED"],
      default: "DRAFT",
      index: true,
    },
    finalizedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    finalizedAt: { type: Date, default: null },
    lockedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MonthlyAttendanceTrackerSchema.index(
  { tenantId: 1, employeeProfileId: 1, month: 1 },
  { unique: true }
);

export function getMonthlyAttendanceTrackerModel(
  conn: Connection
): Model<IMonthlyAttendanceTracker> {
  return (
    (conn.models.HrmsMonthlyAttendanceTracker as Model<IMonthlyAttendanceTracker>) ||
    conn.model<IMonthlyAttendanceTracker>(
      "HrmsMonthlyAttendanceTracker",
      MonthlyAttendanceTrackerSchema
    )
  );
}

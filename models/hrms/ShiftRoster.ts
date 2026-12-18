import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IShift {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakMinutes: number;
  workingMinutes: number;
  graceMinutes: number;
  overtimeEnabled: boolean;
  overtimeThresholdMinutes: number;
  weeklyOffDays: number[]; // 0=Sun .. 6=Sat
  isNightShift: boolean;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ShiftSchema = new Schema<IShift>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    breakMinutes: { type: Number, default: 60, min: 0 },
    workingMinutes: { type: Number, default: 480, min: 0 },
    graceMinutes: { type: Number, default: 10, min: 0 },
    overtimeEnabled: { type: Boolean, default: true },
    overtimeThresholdMinutes: { type: Number, default: 30, min: 0 },
    weeklyOffDays: { type: [Number], default: [0] },
    isNightShift: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

ShiftSchema.index({ tenantId: 1, code: 1 }, { unique: true });

export function getShiftModel(conn: Connection): Model<IShift> {
  return (
    (conn.models.HrmsShift as Model<IShift>) ||
    conn.model<IShift>("HrmsShift", ShiftSchema)
  );
}

export type RosterScopeType = "ORGANIZATION" | "DEPARTMENT" | "TEAM" | "EMPLOYEE";
export type RosterStatus = "DRAFT" | "PENDING_APPROVAL" | "PUBLISHED" | "ARCHIVED";

export interface IRoster {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  title: string;
  scopeType: RosterScopeType;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  teamName?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: RosterStatus;
  notes?: string;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId | null;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const RosterSchema = new Schema<IRoster>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    title: { type: String, required: true, trim: true },
    scopeType: {
      type: String,
      enum: ["ORGANIZATION", "DEPARTMENT", "TEAM", "EMPLOYEE"],
      default: "DEPARTMENT",
    },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    teamName: { type: String, default: "" },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: {
      type: String,
      enum: ["DRAFT", "PENDING_APPROVAL", "PUBLISHED", "ARCHIVED"],
      default: "DRAFT",
      index: true,
    },
    notes: { type: String, default: "" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

RosterSchema.index({ tenantId: 1, startDate: 1, endDate: 1 });

export function getRosterModel(conn: Connection): Model<IRoster> {
  return (
    (conn.models.HrmsRoster as Model<IRoster>) ||
    conn.model<IRoster>("HrmsRoster", RosterSchema)
  );
}

export interface IShiftAssignment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  rosterId?: Types.ObjectId | null;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  shiftId: Types.ObjectId;
  shiftCode: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  isNightShift: boolean;
  assignmentDate: string; // YYYY-MM-DD
  isWeeklyOff: boolean;
  isHolidayShift: boolean;
  status: "SCHEDULED" | "PUBLISHED" | "CANCELLED";
  assignedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ShiftAssignmentSchema = new Schema<IShiftAssignment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    rosterId: { type: Schema.Types.ObjectId, ref: "HrmsRoster", default: null, index: true },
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
    shiftId: { type: Schema.Types.ObjectId, ref: "HrmsShift", required: true },
    shiftCode: { type: String, required: true, uppercase: true },
    shiftName: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    breakMinutes: { type: Number, default: 60, min: 0 },
    graceMinutes: { type: Number, default: 10, min: 0 },
    isNightShift: { type: Boolean, default: false },
    assignmentDate: { type: String, required: true, index: true },
    isWeeklyOff: { type: Boolean, default: false },
    isHolidayShift: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["SCHEDULED", "PUBLISHED", "CANCELLED"],
      default: "SCHEDULED",
    },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

ShiftAssignmentSchema.index({
  tenantId: 1,
  employeeProfileId: 1,
  assignmentDate: 1,
});

export function getShiftAssignmentModel(
  conn: Connection
): Model<IShiftAssignment> {
  return (
    (conn.models.HrmsShiftAssignment as Model<IShiftAssignment>) ||
    conn.model<IShiftAssignment>("HrmsShiftAssignment", ShiftAssignmentSchema)
  );
}

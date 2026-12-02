import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IEmployee {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  empCode: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  baseSalary: number;
  status: "ACTIVE" | "ON_LEAVE" | "EXITED";
}

const EmployeeSchema = new Schema<IEmployee>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    empCode: { type: String, required: true, uppercase: true },
    name: { type: String, required: true },
    email: { type: String, required: true, lowercase: true },
    department: { type: String, required: true },
    designation: { type: String, required: true },
    baseSalary: { type: Number, default: 50000, min: 0 },
    status: { type: String, enum: ["ACTIVE", "ON_LEAVE", "EXITED"], default: "ACTIVE" },
  },
  { timestamps: true }
);

export function getEmployeeModel(conn: Connection): Model<IEmployee> {
  return (conn.models.Employee as Model<IEmployee>) || conn.model<IEmployee>("Employee", EmployeeSchema);
}

export interface IAttendance {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeEmail: string;
  employeeName: string;
  date: string;
  mode: "BIOMETRIC" | "GEOFENCE" | "FACE_AUTH";
  status: "PRESENT" | "LATE" | "HALF_DAY";
  punchedAt: Date;
}

const AttendanceSchema = new Schema<IAttendance>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeEmail: { type: String, required: true, lowercase: true },
    employeeName: { type: String, required: true },
    date: { type: String, required: true },
    mode: { type: String, enum: ["BIOMETRIC", "GEOFENCE", "FACE_AUTH"], default: "GEOFENCE" },
    status: { type: String, enum: ["PRESENT", "LATE", "HALF_DAY"], default: "PRESENT" },
    punchedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export function getAttendanceModel(conn: Connection): Model<IAttendance> {
  return (conn.models.Attendance as Model<IAttendance>) || conn.model<IAttendance>("Attendance", AttendanceSchema);
}

export interface ILeaveRequest {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeEmail: string;
  employeeName: string;
  leaveType: "CASUAL" | "SICK" | "EARNED";
  fromDate: string;
  toDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdBy?: Types.ObjectId | null;
}

const LeaveRequestSchema = new Schema<ILeaveRequest>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeEmail: { type: String, required: true, lowercase: true },
    employeeName: { type: String, required: true },
    leaveType: { type: String, enum: ["CASUAL", "SICK", "EARNED"], default: "CASUAL" },
    fromDate: { type: String, required: true },
    toDate: { type: String, required: true },
    reason: { type: String, default: "" },
    status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getLeaveRequestModel(conn: Connection): Model<ILeaveRequest> {
  return (
    (conn.models.LeaveRequest as Model<ILeaveRequest>) ||
    conn.model<ILeaveRequest>("LeaveRequest", LeaveRequestSchema)
  );
}

export interface IPurchaseOrder {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  poNumber: string;
  vendorName: string;
  itemSummary: string;
  amount: number;
  status: "PO_ISSUED" | "GRN_RECEIVED" | "THREE_WAY_MATCHED" | "PAID";
  createdBy?: Types.ObjectId | null;
}

const PurchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    poNumber: { type: String, required: true, uppercase: true },
    vendorName: { type: String, required: true },
    itemSummary: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["PO_ISSUED", "GRN_RECEIVED", "THREE_WAY_MATCHED", "PAID"],
      default: "PO_ISSUED",
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getPurchaseOrderModel(conn: Connection): Model<IPurchaseOrder> {
  return (
    (conn.models.PurchaseOrder as Model<IPurchaseOrder>) ||
    conn.model<IPurchaseOrder>("PurchaseOrder", PurchaseOrderSchema)
  );
}

export interface IExpenseClaim {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  claimNumber: string;
  employeeName: string;
  category: "TRAVEL" | "BRANCH_OPEX" | "CLIENT_MEETING" | "FIELD_FUEL";
  amount: number;
  notes: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdBy?: Types.ObjectId | null;
}

const ExpenseClaimSchema = new Schema<IExpenseClaim>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    claimNumber: { type: String, required: true, uppercase: true },
    employeeName: { type: String, required: true },
    category: {
      type: String,
      enum: ["TRAVEL", "BRANCH_OPEX", "CLIENT_MEETING", "FIELD_FUEL"],
      default: "TRAVEL",
    },
    amount: { type: Number, required: true, min: 0 },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getExpenseClaimModel(conn: Connection): Model<IExpenseClaim> {
  return (
    (conn.models.ExpenseClaim as Model<IExpenseClaim>) ||
    conn.model<IExpenseClaim>("ExpenseClaim", ExpenseClaimSchema)
  );
}

export interface IJournalEntry {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  journalNumber: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  costCenter: string;
  postedAt: Date;
}

const JournalEntrySchema = new Schema<IJournalEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    journalNumber: { type: String, required: true, uppercase: true },
    description: { type: String, required: true },
    debitAccount: { type: String, required: true },
    creditAccount: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    costCenter: { type: String, default: "HQ" },
    postedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export function getJournalEntryModel(conn: Connection): Model<IJournalEntry> {
  return (
    (conn.models.JournalEntry as Model<IJournalEntry>) ||
    conn.model<IJournalEntry>("JournalEntry", JournalEntrySchema)
  );
}

export interface IPayRun {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  month: string; // YYYY-MM
  employeeCount: number;
  grossTotal: number;
  netTotal: number;
  status: "DRAFT" | "LOCKED";
  createdAt: Date;
}

const PayRunSchema = new Schema<IPayRun>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    month: { type: String, required: true },
    employeeCount: { type: Number, default: 0 },
    grossTotal: { type: Number, default: 0 },
    netTotal: { type: Number, default: 0 },
    status: { type: String, enum: ["DRAFT", "LOCKED"], default: "LOCKED" },
  },
  { timestamps: true }
);

export function getPayRunModel(conn: Connection): Model<IPayRun> {
  return (conn.models.PayRun as Model<IPayRun>) || conn.model<IPayRun>("PayRun", PayRunSchema);
}

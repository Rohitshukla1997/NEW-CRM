import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ISalaryStructureV2 {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  effectiveFrom: string;
  basicPercentageOfCTC: number;
  hraPercentageOfBasic: number;
  specialAllowanceAmount: number;
  conveyanceAllowance: number;
  medicalAllowance: number;
  pfEmployeePercentage: number;
  esiEnabled: boolean;
  esiEmployeePercentage: number;
  professionalTaxMonthly: number;
  tdsPercentage: number;
  lateArrivalDeductionPercentage: number;
  overtimeRateMultiplier: number;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const SalaryStructureV2Schema = new Schema<ISalaryStructureV2>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    effectiveFrom: { type: String, required: true },
    basicPercentageOfCTC: { type: Number, default: 50, min: 1, max: 100 },
    hraPercentageOfBasic: { type: Number, default: 20, min: 0, max: 100 },
    specialAllowanceAmount: { type: Number, default: 0, min: 0 },
    conveyanceAllowance: { type: Number, default: 0, min: 0 },
    medicalAllowance: { type: Number, default: 0, min: 0 },
    pfEmployeePercentage: { type: Number, default: 12, min: 0, max: 100 },
    esiEnabled: { type: Boolean, default: false },
    esiEmployeePercentage: { type: Number, default: 0.75, min: 0, max: 100 },
    professionalTaxMonthly: { type: Number, default: 200, min: 0 },
    tdsPercentage: { type: Number, default: 0, min: 0, max: 100 },
    lateArrivalDeductionPercentage: { type: Number, default: 0, min: 0, max: 100 },
    overtimeRateMultiplier: { type: Number, default: 1.5, min: 1, max: 5 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

SalaryStructureV2Schema.index({ tenantId: 1, code: 1 }, { unique: true });

export function getSalaryStructureModel(
  conn: Connection
): Model<ISalaryStructureV2> {
  if (
    conn.models.HrmsSalaryStructure &&
    !conn.models.HrmsSalaryStructure.schema.path("basicPercentageOfCTC")
  ) {
    conn.deleteModel("HrmsSalaryStructure");
  }
  return (
    (conn.models.HrmsSalaryStructure as Model<ISalaryStructureV2>) ||
    conn.model<ISalaryStructureV2>(
      "HrmsSalaryStructure",
      SalaryStructureV2Schema
    )
  );
}

export type PayrollTrackStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "DISBURSED";

export interface IPayrollOverrideEntry {
  field: "bonusOverridePaise" | "penaltyOverridePaise";
  amountPaise: number;
  reason: string;
  changedBy: Types.ObjectId;
  changedAt: Date;
}

export interface IPayrollTrackV2 {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  designation: string;
  organizationName: string;
  orgUnitId?: Types.ObjectId | null;
  monthlyAttendanceTrackerId: Types.ObjectId;
  payPeriod: string; // YYYY-MM
  // Attendance snapshot
  totalCalendarDays: number;
  totalWeeklyOffs: number;
  totalWorkingDays: number;
  effectiveWorkingDays: number;
  payableDays: number;
  presentDays: number;
  paidLeaveDays: number;
  holidayDays: number;
  halfDays: number;
  absentDays: number;
  lateDays: number;
  overtimeMinutes: number;
  // Monetary figures in PAISE (1 INR = 100 paise)
  monthlyBaseCTCPaise: number;
  proportion: number;
  basicPayPaise: number;
  hraPaise: number;
  specialAllowancePaise: number;
  conveyanceAllowancePaise: number;
  medicalAllowancePaise: number;
  overtimePayPaise: number;
  bonusOverridePaise: number;
  totalEarningsPaise: number;
  pfDeductionPaise: number;
  esiDeductionPaise: number;
  professionalTaxPaise: number;
  tdsDeductionPaise: number;
  lateDeductionPaise: number;
  penaltyOverridePaise: number;
  totalDeductionsPaise: number;
  netPayPaise: number;
  // Lifecycle & optimistic locking
  status: PayrollTrackStatus;
  version: number;
  overrideHistory: IPayrollOverrideEntry[];
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId | null;
  disbursedBy?: Types.ObjectId | null;
  disbursedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PayrollTrackV2Schema = new Schema<IPayrollTrackV2>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    fullName: { type: String, required: true },
    designation: { type: String, default: "" },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    monthlyAttendanceTrackerId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsMonthlyAttendanceTracker",
      required: true,
    },
    payPeriod: { type: String, required: true, index: true },
    totalCalendarDays: { type: Number, required: true },
    totalWeeklyOffs: { type: Number, default: 0 },
    totalWorkingDays: { type: Number, required: true },
    effectiveWorkingDays: { type: Number, required: true },
    payableDays: { type: Number, required: true },
    presentDays: { type: Number, default: 0 },
    paidLeaveDays: { type: Number, default: 0 },
    holidayDays: { type: Number, default: 0 },
    halfDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    lateDays: { type: Number, default: 0 },
    overtimeMinutes: { type: Number, default: 0 },
    monthlyBaseCTCPaise: { type: Number, required: true },
    proportion: { type: Number, required: true },
    basicPayPaise: { type: Number, required: true },
    hraPaise: { type: Number, required: true },
    specialAllowancePaise: { type: Number, default: 0 },
    conveyanceAllowancePaise: { type: Number, default: 0 },
    medicalAllowancePaise: { type: Number, default: 0 },
    overtimePayPaise: { type: Number, default: 0 },
    bonusOverridePaise: { type: Number, default: 0 },
    totalEarningsPaise: { type: Number, required: true },
    pfDeductionPaise: { type: Number, default: 0 },
    esiDeductionPaise: { type: Number, default: 0 },
    professionalTaxPaise: { type: Number, default: 0 },
    tdsDeductionPaise: { type: Number, default: 0 },
    lateDeductionPaise: { type: Number, default: 0 },
    penaltyOverridePaise: { type: Number, default: 0 },
    totalDeductionsPaise: { type: Number, required: true },
    netPayPaise: { type: Number, required: true },
    status: {
      type: String,
      enum: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "DISBURSED"],
      default: "DRAFT",
      index: true,
    },
    version: { type: Number, default: 1 },
    overrideHistory: {
      type: [
        {
          field: { type: String, required: true },
          amountPaise: { type: Number, required: true },
          reason: { type: String, required: true },
          changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
          changedAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    disbursedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    disbursedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PayrollTrackV2Schema.index(
  { tenantId: 1, employeeProfileId: 1, payPeriod: 1 },
  { unique: true }
);

export function getPayrollTrackV2Model(
  conn: Connection
): Model<IPayrollTrackV2> {
  return (
    (conn.models.HrmsPayrollTrackV2 as Model<IPayrollTrackV2>) ||
    conn.model<IPayrollTrackV2>("HrmsPayrollTrackV2", PayrollTrackV2Schema)
  );
}

export interface IPayrollLineItem {
  code: string;
  name: string;
  amount: number; // INR for Payslip display
}

export interface IPayslip {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  payrollTrackId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  designation: string;
  departmentName: string;
  organizationName: string;
  payPeriod: string;
  paidDays: number;
  unpaidDays: number;
  earnings: IPayrollLineItem[];
  deductions: IPayrollLineItem[];
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  paymentStatus: "RELEASED" | "PAID";
  releasedAt: Date;
}

const PayslipLineItemSchema = new Schema<IPayrollLineItem>(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    amount: { type: Number, required: true },
  },
  { _id: false }
);

const PayslipSchema = new Schema<IPayslip>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    payrollTrackId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsPayrollTrackV2",
      required: true,
    },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employeeId: { type: String, required: true },
    fullName: { type: String, required: true },
    designation: { type: String, default: "" },
    departmentName: { type: String, default: "" },
    organizationName: { type: String, default: "" },
    payPeriod: { type: String, required: true, index: true },
    paidDays: { type: Number, required: true },
    unpaidDays: { type: Number, default: 0 },
    earnings: { type: [PayslipLineItemSchema], default: [] },
    deductions: { type: [PayslipLineItemSchema], default: [] },
    grossSalary: { type: Number, required: true },
    totalDeductions: { type: Number, required: true },
    netSalary: { type: Number, required: true },
    paymentStatus: { type: String, enum: ["RELEASED", "PAID"], default: "PAID" },
    releasedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);

PayslipSchema.index({ tenantId: 1, payrollTrackId: 1 }, { unique: true });

export function getPayslipModel(conn: Connection): Model<IPayslip> {
  if (
    conn.models.HrmsPayslip &&
    !conn.models.HrmsPayslip.schema.path("payrollTrackId")
  ) {
    conn.deleteModel("HrmsPayslip");
  }
  return (
    (conn.models.HrmsPayslip as Model<IPayslip>) ||
    conn.model<IPayslip>("HrmsPayslip", PayslipSchema)
  );
}

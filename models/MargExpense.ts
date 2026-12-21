import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IMargExpenseCategory {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  code: string;
  name: string;
  expenseNature: "DIRECT" | "INDIRECT";
  accountId?: Types.ObjectId | null;
  isSystem: boolean;
  isActive: boolean;
}

const MargExpenseCategorySchema = new Schema<IMargExpenseCategory>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    expenseNature: { type: String, enum: ["DIRECT", "INDIRECT"], default: "INDIRECT" },
    accountId: { type: Schema.Types.ObjectId, ref: "MargAccount", default: null },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

MargExpenseCategorySchema.index({ tenantId: 1, companyId: 1, code: 1 }, { unique: true });

export type MargExpenseStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "POSTED"
  | "REJECTED"
  | "CANCELLED";

export interface IMargExpense {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  financialYearId?: Types.ObjectId | null;
  expenseNo: string;
  expenseDate: Date;
  categoryCode: string;
  categoryName: string;
  expenseNature: "DIRECT" | "INDIRECT";
  title: string;
  vendorLedgerId?: Types.ObjectId | null;
  vendorName: string;
  department: string;
  branch: string;
  cashBankId?: Types.ObjectId | null;
  cashBankName: string;
  mode: "CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS";
  referenceNo: string;
  amount: number;
  discountAmount: number;
  taxableAmount: number;
  gstPct: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  isGstEligible: boolean;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  attachments: { name: string; url: string; mimeType: string }[];
  notes: string;
  status: MargExpenseStatus;
  journalId?: Types.ObjectId | null;
  idempotencyKey?: string;
  createdById: string;
  approvedById?: string;
  rejectedReason?: string;
  postedAt?: Date | null;
  cancelledAt?: Date | null;
}

const MargExpenseSchema = new Schema<IMargExpense>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null },
    expenseNo: { type: String, required: true, trim: true },
    expenseDate: { type: Date, default: Date.now, index: true },
    categoryCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    categoryName: { type: String, required: true, trim: true },
    expenseNature: { type: String, enum: ["DIRECT", "INDIRECT"], default: "INDIRECT" },
    title: { type: String, required: true, trim: true },
    vendorLedgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", default: null, index: true },
    vendorName: { type: String, default: "", trim: true },
    department: { type: String, default: "", trim: true },
    branch: { type: String, default: "", trim: true },
    cashBankId: { type: Schema.Types.ObjectId, ref: "MargCashBank", default: null },
    cashBankName: { type: String, default: "" },
    mode: { type: String, enum: ["CASH", "BANK", "UPI", "CHEQUE", "NEFT", "RTGS"], default: "CASH" },
    referenceNo: { type: String, default: "" },
    amount: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxableAmount: { type: Number, default: 0, min: 0 },
    gstPct: { type: Number, default: 0, min: 0 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    isGstEligible: { type: Boolean, default: true },
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 },
    paymentStatus: { type: String, enum: ["UNPAID", "PARTIAL", "PAID"], default: "PAID", index: true },
    attachments: [
      {
        name: { type: String, required: true },
        url: { type: String, required: true },
        mimeType: { type: String, default: "application/octet-stream" },
      },
    ],
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "POSTED", "REJECTED", "CANCELLED"],
      default: "POSTED",
      index: true,
    },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    idempotencyKey: { type: String, default: undefined },
    createdById: { type: String, default: "" },
    approvedById: { type: String, default: "" },
    rejectedReason: { type: String, default: "" },
    postedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MargExpenseSchema.index({ tenantId: 1, companyId: 1, expenseNo: 1 }, { unique: true });
MargExpenseSchema.index({ tenantId: 1, companyId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

export const getMargExpenseCategoryModel = (c: Connection): Model<IMargExpenseCategory> =>
  (c.models.MargExpenseCategory as Model<IMargExpenseCategory>) ||
  c.model<IMargExpenseCategory>("MargExpenseCategory", MargExpenseCategorySchema);

export const getMargExpenseModel = (c: Connection): Model<IMargExpense> =>
  (c.models.MargExpense as Model<IMargExpense>) ||
  c.model<IMargExpense>("MargExpense", MargExpenseSchema);

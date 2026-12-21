import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IMargBillAllocation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  voucherId: Types.ObjectId;
  billId: Types.ObjectId;
  billNo: string;
  ledgerId: Types.ObjectId;
  allocatedAmount: number;
  allocationType: "AGAINST_BILL" | "ADVANCE" | "ADJUSTMENT";
  isReversed: boolean;
  allocatedAt: Date;
}

const MargBillAllocationSchema = new Schema<IMargBillAllocation>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    voucherId: { type: Schema.Types.ObjectId, ref: "MargVoucher", required: true, index: true },
    billId: { type: Schema.Types.ObjectId, ref: "MargBill", required: true, index: true },
    billNo: { type: String, required: true },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true, index: true },
    allocatedAmount: { type: Number, required: true, min: 0 },
    allocationType: {
      type: String,
      enum: ["AGAINST_BILL", "ADVANCE", "ADJUSTMENT"],
      default: "AGAINST_BILL",
    },
    isReversed: { type: Boolean, default: false, index: true },
    allocatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export interface IMargBankReconciliation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  cashBankId: Types.ObjectId;
  voucherId?: Types.ObjectId | null;
  contraId?: Types.ObjectId | null;
  referenceNo: string;
  bookDate: Date;
  bankDate?: Date | null;
  amount: number;
  status: "PENDING" | "CLEARED" | "BOUNCED";
  notes: string;
  reconciledById?: string;
}

const MargBankReconciliationSchema = new Schema<IMargBankReconciliation>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    cashBankId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true, index: true },
    voucherId: { type: Schema.Types.ObjectId, ref: "MargVoucher", default: null, index: true },
    contraId: { type: Schema.Types.ObjectId, ref: "MargContra", default: null, index: true },
    referenceNo: { type: String, default: "" },
    bookDate: { type: Date, required: true },
    bankDate: { type: Date, default: null },
    amount: { type: Number, required: true },
    status: { type: String, enum: ["PENDING", "CLEARED", "BOUNCED"], default: "PENDING", index: true },
    notes: { type: String, default: "" },
    reconciledById: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getMargBillAllocationModel = (c: Connection): Model<IMargBillAllocation> =>
  (c.models.MargBillAllocation as Model<IMargBillAllocation>) ||
  c.model<IMargBillAllocation>("MargBillAllocation", MargBillAllocationSchema);

export const getMargBankReconciliationModel = (c: Connection): Model<IMargBankReconciliation> =>
  (c.models.MargBankReconciliation as Model<IMargBankReconciliation>) ||
  c.model<IMargBankReconciliation>("MargBankReconciliation", MargBankReconciliationSchema);

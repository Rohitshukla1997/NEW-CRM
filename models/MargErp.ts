import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IMargCompany {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyCode: string;
  name: string;
  gstin: string;
  financialYear: string;
  state: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  isDefault: boolean;
}
const MargCompanySchema = new Schema<IMargCompany>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    gstin: { type: String, default: "", trim: true },
    financialYear: { type: String, default: "2026-2027" },
    state: { type: String, default: "" },
    address: { type: String, default: "" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    currency: { type: String, default: "INR" },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export interface IMargItem {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  code: string;
  name: string;
  hsnCode: string;
  unit: string;
  batchNo: string;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  gstPct: number;
  openingStock: number;
  currentStock: number;
}
const MargItemSchema = new Schema<IMargItem>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    hsnCode: { type: String, default: "" },
    unit: { type: String, default: "PCS" },
    batchNo: { type: String, default: "" },
    mrp: { type: Number, default: 0 },
    purchaseRate: { type: Number, default: 0 },
    saleRate: { type: Number, default: 0 },
    gstPct: { type: Number, default: 18 },
    openingStock: { type: Number, default: 0 },
    currentStock: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IMargLedger {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  name: string;
  group: "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR";
  mobile: string;
  email: string;
  gstin: string;
  address: string;
  city: string;
  creditLimit: number;
  openingBalance: number;
  openingType: "DR" | "CR";
}
const MargLedgerSchema = new Schema<IMargLedger>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    name: { type: String, required: true, trim: true },
    group: { type: String, enum: ["SUNDRY_DEBTOR", "SUNDRY_CREDITOR"], default: "SUNDRY_DEBTOR" },
    mobile: { type: String, default: "" },
    email: { type: String, default: "" },
    gstin: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    creditLimit: { type: Number, default: 0 },
    openingBalance: { type: Number, default: 0 },
    openingType: { type: String, enum: ["DR", "CR"], default: "DR" },
  },
  { timestamps: true }
);

export interface IMargCashBank {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  name: string;
  kind: "CASH" | "BANK";
  bankName: string;
  accountNo: string;
  ifsc: string;
  openingBalance: number;
  currentBalance: number;
}
const MargCashBankSchema = new Schema<IMargCashBank>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: ["CASH", "BANK"], default: "CASH" },
    bankName: { type: String, default: "" },
    accountNo: { type: String, default: "" },
    ifsc: { type: String, default: "" },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IMargBillLine {
  itemId?: Types.ObjectId | null;
  itemName: string;
  code: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstPct: number;
  amount: number;
}

export interface IMargBill {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  billNo: string;
  billType: "SALES" | "PURCHASE";
  billDate: Date;
  ledgerId: Types.ObjectId;
  ledgerName: string;
  items: IMargBillLine[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  notes: string;
}
const MargBillSchema = new Schema<IMargBill>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    billNo: { type: String, required: true },
    billType: { type: String, enum: ["SALES", "PURCHASE"], required: true, index: true },
    billDate: { type: Date, default: Date.now },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true, index: true },
    ledgerName: { type: String, required: true },
    items: [
      {
        itemId: { type: Schema.Types.ObjectId, ref: "MargItem", default: null },
        itemName: { type: String, required: true },
        code: { type: String, default: "" },
        qty: { type: Number, required: true },
        rate: { type: Number, required: true },
        discountPct: { type: Number, default: 0 },
        gstPct: { type: Number, default: 0 },
        amount: { type: Number, required: true },
      },
    ],
    subtotal: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ["UNPAID", "PARTIAL", "PAID"], default: "UNPAID" },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IMargVoucher {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  voucherNo: string;
  voucherType: "RECEIPT" | "PAYMENT";
  voucherDate: Date;
  ledgerId: Types.ObjectId;
  ledgerName: string;
  billId?: Types.ObjectId | null;
  billNo: string;
  cashBankId: Types.ObjectId;
  cashBankName: string;
  amount: number;
  mode: "CASH" | "BANK" | "UPI" | "CHEQUE";
  referenceNo: string;
  narration: string;
}
const MargVoucherSchema = new Schema<IMargVoucher>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    voucherNo: { type: String, required: true },
    voucherType: { type: String, enum: ["RECEIPT", "PAYMENT"], required: true, index: true },
    voucherDate: { type: Date, default: Date.now },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true, index: true },
    ledgerName: { type: String, required: true },
    billId: { type: Schema.Types.ObjectId, ref: "MargBill", default: null, index: true },
    billNo: { type: String, default: "" },
    cashBankId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    cashBankName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: ["CASH", "BANK", "UPI", "CHEQUE"], default: "CASH" },
    referenceNo: { type: String, default: "" },
    narration: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IMargReturn {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  returnNo: string;
  returnType: "SALES_RETURN" | "PURCHASE_RETURN";
  returnDate: Date;
  ledgerId: Types.ObjectId;
  ledgerName: string;
  billId?: Types.ObjectId | null;
  billNo: string;
  items: { itemId?: Types.ObjectId | null; itemName: string; qty: number; rate: number; gstPct: number; amount: number }[];
  totalAmount: number;
  reason: string;
}
const MargReturnSchema = new Schema<IMargReturn>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    returnNo: { type: String, required: true },
    returnType: { type: String, enum: ["SALES_RETURN", "PURCHASE_RETURN"], required: true, index: true },
    returnDate: { type: Date, default: Date.now },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true },
    ledgerName: { type: String, required: true },
    billId: { type: Schema.Types.ObjectId, ref: "MargBill", default: null },
    billNo: { type: String, default: "" },
    items: [
      {
        itemId: { type: Schema.Types.ObjectId, ref: "MargItem", default: null },
        itemName: { type: String, required: true },
        qty: { type: Number, required: true },
        rate: { type: Number, required: true },
        gstPct: { type: Number, default: 0 },
        amount: { type: Number, required: true },
      },
    ],
    totalAmount: { type: Number, required: true },
    reason: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IMargContra {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  contraNo: string;
  contraDate: Date;
  fromAccountId: Types.ObjectId;
  fromAccountName: string;
  toAccountId: Types.ObjectId;
  toAccountName: string;
  amount: number;
  referenceNo: string;
  narration: string;
}
const MargContraSchema = new Schema<IMargContra>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    contraNo: { type: String, required: true },
    contraDate: { type: Date, default: Date.now },
    fromAccountId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    fromAccountName: { type: String, required: true },
    toAccountId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    toAccountName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    referenceNo: { type: String, default: "" },
    narration: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getMargCompanyModel = (c: Connection): Model<IMargCompany> =>
  (c.models.MargCompany as Model<IMargCompany>) || c.model<IMargCompany>("MargCompany", MargCompanySchema);
export const getMargItemModel = (c: Connection): Model<IMargItem> =>
  (c.models.MargItem as Model<IMargItem>) || c.model<IMargItem>("MargItem", MargItemSchema);
export const getMargLedgerModel = (c: Connection): Model<IMargLedger> =>
  (c.models.MargLedger as Model<IMargLedger>) || c.model<IMargLedger>("MargLedger", MargLedgerSchema);
export const getMargCashBankModel = (c: Connection): Model<IMargCashBank> =>
  (c.models.MargCashBank as Model<IMargCashBank>) || c.model<IMargCashBank>("MargCashBank", MargCashBankSchema);
export const getMargBillModel = (c: Connection): Model<IMargBill> =>
  (c.models.MargBill as Model<IMargBill>) || c.model<IMargBill>("MargBill", MargBillSchema);
export const getMargVoucherModel = (c: Connection): Model<IMargVoucher> =>
  (c.models.MargVoucher as Model<IMargVoucher>) || c.model<IMargVoucher>("MargVoucher", MargVoucherSchema);
export const getMargReturnModel = (c: Connection): Model<IMargReturn> =>
  (c.models.MargReturn as Model<IMargReturn>) || c.model<IMargReturn>("MargReturn", MargReturnSchema);
export const getMargContraModel = (c: Connection): Model<IMargContra> =>
  (c.models.MargContra as Model<IMargContra>) || c.model<IMargContra>("MargContra", MargContraSchema);

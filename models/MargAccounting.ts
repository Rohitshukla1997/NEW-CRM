import { Schema, type Connection, type Model, type Types } from "mongoose";

export type AccountNature = "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE";

export interface IMargAccountGroup {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  code: string;
  name: string;
  nature: AccountNature;
  parentGroupId?: Types.ObjectId | null;
  isSystem: boolean;
}

const MargAccountGroupSchema = new Schema<IMargAccountGroup>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    nature: { type: String, enum: ["ASSET", "LIABILITY", "INCOME", "EXPENSE"], required: true },
    parentGroupId: { type: Schema.Types.ObjectId, ref: "MargAccountGroup", default: null },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true }
);

MargAccountGroupSchema.index({ tenantId: 1, companyId: 1, code: 1 }, { unique: true });

export interface IMargAccount {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  groupId: Types.ObjectId;
  code: string;
  name: string;
  nature: AccountNature;
  openingBalance: number;
  openingType: "DR" | "CR";
  ledgerId?: Types.ObjectId | null;
  cashBankId?: Types.ObjectId | null;
  isSystem: boolean;
  isActive: boolean;
}

const MargAccountSchema = new Schema<IMargAccount>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: "MargAccountGroup", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    nature: { type: String, enum: ["ASSET", "LIABILITY", "INCOME", "EXPENSE"], required: true },
    openingBalance: { type: Number, default: 0 },
    openingType: { type: String, enum: ["DR", "CR"], default: "DR" },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", default: null, index: true },
    cashBankId: { type: Schema.Types.ObjectId, ref: "MargCashBank", default: null, index: true },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

MargAccountSchema.index({ tenantId: 1, companyId: 1, code: 1 }, { unique: true });

export interface IMargFinancialYear {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  label: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  isLocked: boolean;
  isClosed: boolean;
  closedAt?: Date | null;
  closedById?: string;
}

const MargFinancialYearSchema = new Schema<IMargFinancialYear>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    label: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isActive: { type: Boolean, default: false },
    isLocked: { type: Boolean, default: false },
    isClosed: { type: Boolean, default: false },
    closedAt: { type: Date, default: null },
    closedById: { type: String, default: "" },
  },
  { timestamps: true }
);

MargFinancialYearSchema.index({ tenantId: 1, companyId: 1, label: 1 }, { unique: true });

export type MargVoucherSequenceType =
  | "SALES"
  | "PURCHASE"
  | "RECEIPT"
  | "PAYMENT"
  | "CONTRA"
  | "JOURNAL"
  | "SALES_RETURN"
  | "PURCHASE_RETURN"
  | "DEBIT_NOTE"
  | "CREDIT_NOTE"
  | "EXPENSE"
  | "PROFORMA"
  | "QUOTATION";

export interface IMargVoucherSequence {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  financialYearId: Types.ObjectId;
  voucherType: MargVoucherSequenceType;
  prefix: string;
  nextNumber: number;
  padding: number;
}

const MargVoucherSequenceSchema = new Schema<IMargVoucherSequence>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", required: true },
    voucherType: {
      type: String,
      enum: [
        "SALES",
        "PURCHASE",
        "RECEIPT",
        "PAYMENT",
        "CONTRA",
        "JOURNAL",
        "SALES_RETURN",
        "PURCHASE_RETURN",
        "DEBIT_NOTE",
        "CREDIT_NOTE",
        "EXPENSE",
        "PROFORMA",
        "QUOTATION",
      ],
      required: true,
    },
    prefix: { type: String, required: true, trim: true },
    nextNumber: { type: Number, default: 1001, min: 1 },
    padding: { type: Number, default: 4, min: 1, max: 10 },
  },
  { timestamps: true }
);

MargVoucherSequenceSchema.index(
  { tenantId: 1, companyId: 1, financialYearId: 1, voucherType: 1 },
  { unique: true }
);

export type MargJournalTransactionType =
  | "SALES"
  | "PURCHASE"
  | "RECEIPT"
  | "PAYMENT"
  | "CONTRA"
  | "JOURNAL"
  | "SALES_RETURN"
  | "PURCHASE_RETURN"
  | "DEBIT_NOTE"
  | "CREDIT_NOTE"
  | "OPENING_BALANCE"
  | "ADJUSTMENT"
  | "EXPENSE";

export interface IMargJournal {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  financialYearId: Types.ObjectId;
  voucherNo: string;
  voucherType: MargJournalTransactionType;
  voucherDate: Date;
  sourceDocId?: Types.ObjectId | null;
  sourceDocType: string;
  debitTotal: number;
  creditTotal: number;
  postingStatus: "POSTED" | "REVERSED";
  narration: string;
  createdById: string;
  approvedById?: string;
  postedAt: Date;
  reversalOfJournalId?: Types.ObjectId | null;
  reversedByJournalId?: Types.ObjectId | null;
  idempotencyKey?: string;
}

const MargJournalSchema = new Schema<IMargJournal>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", required: true, index: true },
    voucherNo: { type: String, required: true, trim: true },
    voucherType: {
      type: String,
      enum: [
        "SALES",
        "PURCHASE",
        "RECEIPT",
        "PAYMENT",
        "CONTRA",
        "JOURNAL",
        "SALES_RETURN",
        "PURCHASE_RETURN",
        "DEBIT_NOTE",
        "CREDIT_NOTE",
        "OPENING_BALANCE",
        "ADJUSTMENT",
        "EXPENSE",
      ],
      required: true,
      index: true,
    },
    voucherDate: { type: Date, required: true, index: true },
    sourceDocId: { type: Schema.Types.ObjectId, default: null, index: true },
    sourceDocType: { type: String, default: "MANUAL" },
    debitTotal: { type: Number, required: true, min: 0 },
    creditTotal: { type: Number, required: true, min: 0 },
    postingStatus: { type: String, enum: ["POSTED", "REVERSED"], default: "POSTED", index: true },
    narration: { type: String, default: "" },
    createdById: { type: String, required: true },
    approvedById: { type: String, default: "" },
    postedAt: { type: Date, default: Date.now },
    reversalOfJournalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    reversedByJournalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

MargJournalSchema.index(
  { tenantId: 1, companyId: 1, financialYearId: 1, voucherNo: 1, voucherType: 1 },
  { unique: true }
);
MargJournalSchema.index({ tenantId: 1, companyId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

export interface IMargJournalLine {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  journalId: Types.ObjectId;
  accountId: Types.ObjectId;
  accountName: string;
  partyId?: Types.ObjectId | null;
  debit: number;
  credit: number;
  narration: string;
}

const MargJournalLineSchema = new Schema<IMargJournalLine>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", required: true, index: true },
    accountId: { type: Schema.Types.ObjectId, ref: "MargAccount", required: true, index: true },
    accountName: { type: String, required: true },
    partyId: { type: Schema.Types.ObjectId, ref: "MargLedger", default: null, index: true },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    narration: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getMargAccountGroupModel = (c: Connection): Model<IMargAccountGroup> =>
  (c.models.MargAccountGroup as Model<IMargAccountGroup>) ||
  c.model<IMargAccountGroup>("MargAccountGroup", MargAccountGroupSchema);

export const getMargAccountModel = (c: Connection): Model<IMargAccount> =>
  (c.models.MargAccount as Model<IMargAccount>) ||
  c.model<IMargAccount>("MargAccount", MargAccountSchema);

export const getMargFinancialYearModel = (c: Connection): Model<IMargFinancialYear> =>
  (c.models.MargFinancialYear as Model<IMargFinancialYear>) ||
  c.model<IMargFinancialYear>("MargFinancialYear", MargFinancialYearSchema);

export const getMargVoucherSequenceModel = (c: Connection): Model<IMargVoucherSequence> =>
  (c.models.MargVoucherSequence as Model<IMargVoucherSequence>) ||
  c.model<IMargVoucherSequence>("MargVoucherSequence", MargVoucherSequenceSchema);

export const getMargJournalModel = (c: Connection): Model<IMargJournal> =>
  (c.models.MargJournal as Model<IMargJournal>) ||
  c.model<IMargJournal>("MargJournal", MargJournalSchema);

export const getMargJournalLineModel = (c: Connection): Model<IMargJournalLine> =>
  (c.models.MargJournalLine as Model<IMargJournalLine>) ||
  c.model<IMargJournalLine>("MargJournalLine", MargJournalLineSchema);

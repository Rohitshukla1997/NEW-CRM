import { Schema, type Connection, type Model, type Types } from "mongoose";

export type MargGstCategory =
  | "REGISTERED_REGULAR"
  | "REGISTERED_COMPOSITION"
  | "UNREGISTERED"
  | "SEZ"
  | "OVERSEAS"
  | "DEEMED_EXPORT"
  | "UIN_HOLDER"
  | "TAX_DEDUCTOR"
  | "TAX_COLLECTOR"
  | "INPUT_SERVICE_DISTRIBUTOR";

export interface IMargCompanyStructuredAddress {
  line1: string;
  line2: string;
  city: string;
  district: string;
  state: string;
  stateCode: string;
  postalCode: string;
  country: string;
}

export interface IMargCompany {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyCode: string;
  name: string;
  abbreviation?: string;
  parentCompanyId?: Types.ObjectId | null;
  country?: string;
  defaultCurrency?: string;
  companyLogo?: string;
  description?: string;
  gstin: string;
  pan?: string;
  defaultGstRate?: number;
  gstCategory?: MargGstCategory;
  dateOfEstablishment?: Date | null;
  dateOfIncorporation?: Date | null;
  registrationDetails?: string;
  financialYear: string;
  state: string;
  address: string;
  structuredAddress?: IMargCompanyStructuredAddress;
  phone: string;
  email: string;
  fax?: string;
  website?: string;
  currency: string;
  isDefault: boolean;
  negativeStockPolicy?: "BLOCK" | "WARN" | "ALLOW";
  valuationMethod?: "FIFO" | "WEIGHTED_AVG";
  gstRegistrations?: { gstin: string; state: string; stateCode: string; legalName?: string; isDefault?: boolean }[];
}
const MargCompanySchema = new Schema<IMargCompany>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    abbreviation: { type: String, default: "", trim: true, uppercase: true },
    parentCompanyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null, index: true },
    country: { type: String, default: "India", trim: true },
    defaultCurrency: { type: String, default: "INR", trim: true, uppercase: true },
    companyLogo: { type: String, default: "" },
    description: { type: String, default: "", trim: true },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    pan: { type: String, default: "", trim: true, uppercase: true },
    defaultGstRate: { type: Number, default: 18 },
    gstCategory: {
      type: String,
      enum: [
        "REGISTERED_REGULAR",
        "REGISTERED_COMPOSITION",
        "UNREGISTERED",
        "SEZ",
        "OVERSEAS",
        "DEEMED_EXPORT",
        "UIN_HOLDER",
        "TAX_DEDUCTOR",
        "TAX_COLLECTOR",
        "INPUT_SERVICE_DISTRIBUTOR",
      ],
      default: "UNREGISTERED",
    },
    dateOfEstablishment: { type: Date, default: null },
    dateOfIncorporation: { type: Date, default: null },
    registrationDetails: { type: String, default: "", trim: true },
    financialYear: { type: String, default: "2026-2027" },
    state: { type: String, default: "" },
    address: { type: String, default: "" },
    structuredAddress: {
      line1: { type: String, default: "", trim: true },
      line2: { type: String, default: "", trim: true },
      city: { type: String, default: "", trim: true },
      district: { type: String, default: "", trim: true },
      state: { type: String, default: "", trim: true },
      stateCode: { type: String, default: "", trim: true },
      postalCode: { type: String, default: "", trim: true },
      country: { type: String, default: "India", trim: true },
    },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    fax: { type: String, default: "", trim: true },
    website: { type: String, default: "", trim: true },
    currency: { type: String, default: "INR" },
    isDefault: { type: Boolean, default: false },
    negativeStockPolicy: { type: String, enum: ["BLOCK", "WARN", "ALLOW"], default: "BLOCK" },
    valuationMethod: { type: String, enum: ["FIFO", "WEIGHTED_AVG"], default: "FIFO" },
    gstRegistrations: [
      {
        gstin: { type: String, required: true, trim: true },
        state: { type: String, default: "" },
        stateCode: { type: String, default: "" },
        legalName: { type: String, default: "" },
        isDefault: { type: Boolean, default: false },
      },
    ],
  },
  { timestamps: true }
);

MargCompanySchema.index(
  { tenantId: 1, abbreviation: 1 },
  {
    unique: true,
    partialFilterExpression: { abbreviation: { $type: "string", $gt: "" } },
  }
);

export type MargCompanyBankAccountType = "CURRENT" | "SAVINGS" | "CASH_CREDIT" | "OVERDRAFT";

export interface IMargCompanyBankAccount {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  accountHolderName: string;
  bankName: string;
  accountNumberEncrypted: string;
  accountNumberLast4: string;
  ifscCode: string;
  branchName: string;
  accountType: MargCompanyBankAccountType;
  isDefault: boolean;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const MargCompanyBankAccountSchema = new Schema<IMargCompanyBankAccount>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    accountHolderName: { type: String, required: true, trim: true },
    bankName: { type: String, required: true, trim: true },
    accountNumberEncrypted: { type: String, required: true },
    accountNumberLast4: { type: String, required: true, trim: true },
    ifscCode: { type: String, required: true, trim: true, uppercase: true },
    branchName: { type: String, default: "", trim: true },
    accountType: {
      type: String,
      enum: ["CURRENT", "SAVINGS", "CASH_CREDIT", "OVERDRAFT"],
      default: "CURRENT",
    },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

MargCompanyBankAccountSchema.index({ tenantId: 1, companyId: 1, isActive: 1 });
MargCompanyBankAccountSchema.index(
  { tenantId: 1, companyId: 1, isDefault: 1 },
  { partialFilterExpression: { isDefault: true, isActive: true } }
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
  gstApplicable?: boolean;
  gstPct: number;
  cgstPct?: number;
  sgstPct?: number;
  igstPct?: number;
  cessPct?: number;
  openingStock: number;
  currentStock: number;
  barcode?: string;
  warehouse?: string;
  minStock?: number;
  maxStock?: number;
  reservedStock?: number;
  isActive?: boolean;
  /** Marg "Status": discontinued items stay on old bills but are not offered on new ones. */
  status?: "CONTINUE" | "DISCONTINUE";
  itemKind?: "GOODS" | "SERVICE";
  isHidden?: boolean;
  allowDecimal?: boolean;
  fastSearch?: string;
  manufacturer?: string;
  itemGroup?: string;
  hsnDescription?: string;
  taxability?: "TAXABLE" | "EXEMPT" | "NIL_RATED" | "NON_GST";
  costRate?: number;
  rateB?: number;
  rateC?: number;
  conversionCase?: number;
  defaultSaleQty?: number;
  allowNegative?: boolean;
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
    gstApplicable: { type: Boolean, default: true },
    gstPct: { type: Number, default: 18 },
    cgstPct: { type: Number, default: 9 },
    sgstPct: { type: Number, default: 9 },
    igstPct: { type: Number, default: 18 },
    cessPct: { type: Number, default: 0 },
    openingStock: { type: Number, default: 0 },
    currentStock: { type: Number, default: 0 },
    barcode: { type: String, default: "", trim: true },
    warehouse: { type: String, default: "MAIN", trim: true },
    minStock: { type: Number, default: 0 },
    maxStock: { type: Number, default: 0 },
    reservedStock: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    status: { type: String, enum: ["CONTINUE", "DISCONTINUE"], default: "CONTINUE" },
    itemKind: { type: String, enum: ["GOODS", "SERVICE"], default: "GOODS" },
    isHidden: { type: Boolean, default: false },
    allowDecimal: { type: Boolean, default: true },
    fastSearch: { type: String, default: "", trim: true },
    manufacturer: { type: String, default: "", trim: true },
    itemGroup: { type: String, default: "", trim: true },
    hsnDescription: { type: String, default: "", trim: true },
    taxability: { type: String, enum: ["TAXABLE", "EXEMPT", "NIL_RATED", "NON_GST"], default: "TAXABLE" },
    costRate: { type: Number, default: 0 },
    rateB: { type: Number, default: 0 },
    rateC: { type: Number, default: 0 },
    conversionCase: { type: Number, default: 0 },
    defaultSaleQty: { type: Number, default: 0 },
    allowNegative: { type: Boolean, default: false },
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
  balancingMethod?: "BILL_BY_BILL" | "ON_ACCOUNT";
  mailTo?: string;
  pinCode?: string;
  state?: string;
  country?: string;
  website?: string;
  contactPerson?: string;
  designation?: string;
  phoneOffice?: string;
  phoneResidence?: string;
  fax?: string;
  gstHeading?: "LOCAL" | "CENTRAL" | "EXPORT" | "EXEMPT";
  ledgerType?: "REGISTERED" | "UNREGISTERED" | "COMPOSITION" | "CONSUMER" | "SEZ" | "OVERSEAS";
  gstinDate?: Date | null;
  pan?: string;
  regNo?: string;
  regNoExpiry?: Date | null;
  ledgerDate?: Date | null;
  isHidden?: boolean;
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
    balancingMethod: { type: String, enum: ["BILL_BY_BILL", "ON_ACCOUNT"], default: "BILL_BY_BILL" },
    mailTo: { type: String, default: "", trim: true },
    pinCode: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    country: { type: String, default: "India", trim: true },
    website: { type: String, default: "", trim: true },
    contactPerson: { type: String, default: "", trim: true },
    designation: { type: String, default: "", trim: true },
    phoneOffice: { type: String, default: "", trim: true },
    phoneResidence: { type: String, default: "", trim: true },
    fax: { type: String, default: "", trim: true },
    gstHeading: { type: String, enum: ["LOCAL", "CENTRAL", "EXPORT", "EXEMPT"], default: "LOCAL" },
    ledgerType: {
      type: String,
      enum: ["REGISTERED", "UNREGISTERED", "COMPOSITION", "CONSUMER", "SEZ", "OVERSEAS"],
      default: "UNREGISTERED",
    },
    gstinDate: { type: Date, default: null },
    pan: { type: String, default: "", trim: true, uppercase: true },
    regNo: { type: String, default: "", trim: true },
    regNoExpiry: { type: Date, default: null },
    ledgerDate: { type: Date, default: Date.now },
    isHidden: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export interface IMargCashBank {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  /** Set when this ledger mirrors a bank account from the company profile. */
  companyBankAccountId?: Types.ObjectId | null;
  name: string;
  kind: "CASH" | "BANK";
  bankName: string;
  accountNo: string;
  ifsc: string;
  openingBalance: number;
  currentBalance: number;
  accountType?: "CASH" | "SAVINGS" | "CURRENT" | "CC_OD";
  isActive?: boolean;
  lastReconciledDate?: Date | null;
  reconciledBalance?: number;
}
const MargCashBankSchema = new Schema<IMargCashBank>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    companyBankAccountId: { type: Schema.Types.ObjectId, ref: "MargCompanyBankAccount", default: null, index: true },
    name: { type: String, required: true, trim: true },
    kind: { type: String, enum: ["CASH", "BANK"], default: "CASH" },
    bankName: { type: String, default: "" },
    accountNo: { type: String, default: "" },
    ifsc: { type: String, default: "" },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    accountType: { type: String, enum: ["CASH", "SAVINGS", "CURRENT", "CC_OD"], default: "CASH" },
    isActive: { type: Boolean, default: true },
    lastReconciledDate: { type: Date, default: null },
    reconciledBalance: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IMargBillLine {
  itemId?: Types.ObjectId | null;
  itemName: string;
  code: string;
  hsnCode?: string;
  batchNo?: string;
  qty: number;
  freeQty?: number;
  rate: number;
  discountPct: number;
  taxableAmount?: number;
  gstPct: number;
  cgstPct?: number;
  sgstPct?: number;
  igstPct?: number;
  cessPct?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  cessAmount?: number;
  amount: number;
}

export interface IMargBill {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  financialYearId?: Types.ObjectId | null;
  series?: string;
  billNo: string;
  billType: "SALES" | "PURCHASE";
  billDate: Date;
  status?: "DRAFT" | "APPROVED" | "POSTED" | "CANCELLED";
  ledgerId: Types.ObjectId;
  ledgerName: string;
  partyGstin?: string;
  placeOfSupply?: string;
  billingAddress?: string;
  shippingAddress?: string;
  warehouse?: string;
  paymentTerms?: string;
  supplyType?: "REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED";
  isRcm?: boolean;
  supplierInvoiceNo?: string;
  items: IMargBillLine[];
  subtotal: number;
  taxableAmount?: number;
  taxAmount: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  cessTotal?: number;
  freight?: number;
  otherCharges?: number;
  crDrNote?: number;
  roundOff?: number;
  discountAmount: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  notes: string;
  journalId?: Types.ObjectId | null;
  idempotencyKey?: string;
  createdById?: string;
  approvedById?: string;
  postedAt?: Date | null;
  cancelledAt?: Date | null;
}
const MargBillSchema = new Schema<IMargBill>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null },
    series: { type: String, default: "MAIN" },
    billNo: { type: String, required: true },
    billType: { type: String, enum: ["SALES", "PURCHASE"], required: true, index: true },
    billDate: { type: Date, default: Date.now },
    status: { type: String, enum: ["DRAFT", "APPROVED", "POSTED", "CANCELLED"], default: "POSTED", index: true },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true, index: true },
    ledgerName: { type: String, required: true },
    partyGstin: { type: String, default: "" },
    placeOfSupply: { type: String, default: "" },
    billingAddress: { type: String, default: "" },
    shippingAddress: { type: String, default: "" },
    warehouse: { type: String, default: "MAIN" },
    paymentTerms: { type: String, default: "" },
    supplyType: { type: String, enum: ["REGULAR", "SEZ", "EXPORT", "EXEMPT", "NIL_RATED"], default: "REGULAR" },
    isRcm: { type: Boolean, default: false },
    supplierInvoiceNo: { type: String, default: "" },
    items: [
      {
        itemId: { type: Schema.Types.ObjectId, ref: "MargItem", default: null },
        itemName: { type: String, required: true },
        code: { type: String, default: "" },
        hsnCode: { type: String, default: "" },
        batchNo: { type: String, default: "" },
        qty: { type: Number, required: true },
        freeQty: { type: Number, default: 0 },
        rate: { type: Number, required: true },
        discountPct: { type: Number, default: 0 },
        taxableAmount: { type: Number, default: 0 },
        gstPct: { type: Number, default: 0 },
        cgstPct: { type: Number, default: 0 },
        sgstPct: { type: Number, default: 0 },
        igstPct: { type: Number, default: 0 },
        cessPct: { type: Number, default: 0 },
        cgstAmount: { type: Number, default: 0 },
        sgstAmount: { type: Number, default: 0 },
        igstAmount: { type: Number, default: 0 },
        cessAmount: { type: Number, default: 0 },
        amount: { type: Number, required: true },
      },
    ],
    subtotal: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    cgstTotal: { type: Number, default: 0 },
    sgstTotal: { type: Number, default: 0 },
    igstTotal: { type: Number, default: 0 },
    cessTotal: { type: Number, default: 0 },
    freight: { type: Number, default: 0 },
    otherCharges: { type: Number, default: 0 },
    crDrNote: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ["UNPAID", "PARTIAL", "PAID"], default: "UNPAID" },
    notes: { type: String, default: "" },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    idempotencyKey: { type: String, default: undefined },
    createdById: { type: String, default: "" },
    approvedById: { type: String, default: "" },
    postedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export interface IMargVoucher {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  financialYearId?: Types.ObjectId | null;
  voucherNo: string;
  voucherType: "RECEIPT" | "PAYMENT";
  voucherDate: Date;
  status?: "DRAFT" | "POSTED" | "CANCELLED";
  ledgerId: Types.ObjectId;
  ledgerName: string;
  billId?: Types.ObjectId | null;
  billNo: string;
  cashBankId: Types.ObjectId;
  cashBankName: string;
  amount: number;
  unallocatedAmount?: number;
  mode: "CASH" | "BANK" | "UPI" | "CHEQUE" | "NEFT" | "RTGS";
  referenceNo: string;
  narration: string;
  journalId?: Types.ObjectId | null;
  idempotencyKey?: string;
  createdById?: string;
  approvedById?: string;
  postedAt?: Date | null;
  cancelledAt?: Date | null;
}
const MargVoucherSchema = new Schema<IMargVoucher>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null },
    voucherNo: { type: String, required: true },
    voucherType: { type: String, enum: ["RECEIPT", "PAYMENT"], required: true, index: true },
    voucherDate: { type: Date, default: Date.now },
    status: { type: String, enum: ["DRAFT", "POSTED", "CANCELLED"], default: "POSTED", index: true },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true, index: true },
    ledgerName: { type: String, required: true },
    billId: { type: Schema.Types.ObjectId, ref: "MargBill", default: null, index: true },
    billNo: { type: String, default: "" },
    cashBankId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    cashBankName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    unallocatedAmount: { type: Number, default: 0, min: 0 },
    mode: { type: String, enum: ["CASH", "BANK", "UPI", "CHEQUE", "NEFT", "RTGS"], default: "CASH" },
    referenceNo: { type: String, default: "" },
    narration: { type: String, default: "" },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    idempotencyKey: { type: String, default: undefined },
    createdById: { type: String, default: "" },
    approvedById: { type: String, default: "" },
    postedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export interface IMargReturn {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  financialYearId?: Types.ObjectId | null;
  returnNo: string;
  returnType: "SALES_RETURN" | "PURCHASE_RETURN";
  returnDate: Date;
  status?: "POSTED" | "CANCELLED";
  ledgerId: Types.ObjectId;
  ledgerName: string;
  billId?: Types.ObjectId | null;
  billNo: string;
  items: { itemId?: Types.ObjectId | null; itemName: string; qty: number; rate: number; gstPct: number; amount: number }[];
  taxableAmount?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  totalAmount: number;
  reason: string;
  journalId?: Types.ObjectId | null;
  createdById?: string;
}
const MargReturnSchema = new Schema<IMargReturn>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null },
    returnNo: { type: String, required: true },
    returnType: { type: String, enum: ["SALES_RETURN", "PURCHASE_RETURN"], required: true, index: true },
    returnDate: { type: Date, default: Date.now },
    status: { type: String, enum: ["POSTED", "CANCELLED"], default: "POSTED", index: true },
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
    taxableAmount: { type: Number, default: 0 },
    cgstTotal: { type: Number, default: 0 },
    sgstTotal: { type: Number, default: 0 },
    igstTotal: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    reason: { type: String, default: "" },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    createdById: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IMargContra {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  financialYearId?: Types.ObjectId | null;
  contraNo: string;
  contraDate: Date;
  status?: "POSTED" | "CANCELLED";
  fromAccountId: Types.ObjectId;
  fromAccountName: string;
  toAccountId: Types.ObjectId;
  toAccountName: string;
  amount: number;
  referenceNo: string;
  narration: string;
  journalId?: Types.ObjectId | null;
  createdById?: string;
}
const MargContraSchema = new Schema<IMargContra>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null },
    contraNo: { type: String, required: true },
    contraDate: { type: Date, default: Date.now },
    status: { type: String, enum: ["POSTED", "CANCELLED"], default: "POSTED", index: true },
    fromAccountId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    fromAccountName: { type: String, required: true },
    toAccountId: { type: Schema.Types.ObjectId, ref: "MargCashBank", required: true },
    toAccountName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    referenceNo: { type: String, default: "" },
    narration: { type: String, default: "" },
    journalId: { type: Schema.Types.ObjectId, ref: "MargJournal", default: null },
    createdById: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getMargCompanyModel = (c: Connection): Model<IMargCompany> => {
  if (c.models.MargCompany && !c.models.MargCompany.schema.path("abbreviation")) {
    c.deleteModel("MargCompany");
  }
  return (c.models.MargCompany as Model<IMargCompany>) || c.model<IMargCompany>("MargCompany", MargCompanySchema);
};
export const getMargCompanyBankAccountModel = (c: Connection): Model<IMargCompanyBankAccount> =>
  (c.models.MargCompanyBankAccount as Model<IMargCompanyBankAccount>) ||
  c.model<IMargCompanyBankAccount>("MargCompanyBankAccount", MargCompanyBankAccountSchema);
export const getMargItemModel = (c: Connection): Model<IMargItem> => {
  if (c.models.MargItem && !c.models.MargItem.schema.path("itemKind")) {
    c.deleteModel("MargItem");
  }
  return (c.models.MargItem as Model<IMargItem>) || c.model<IMargItem>("MargItem", MargItemSchema);
};
export const getMargLedgerModel = (c: Connection): Model<IMargLedger> => {
  if (c.models.MargLedger && !c.models.MargLedger.schema.path("gstHeading")) {
    c.deleteModel("MargLedger");
  }
  return (c.models.MargLedger as Model<IMargLedger>) || c.model<IMargLedger>("MargLedger", MargLedgerSchema);
};
export const getMargCashBankModel = (c: Connection): Model<IMargCashBank> => {
  if (c.models.MargCashBank && !c.models.MargCashBank.schema.path("companyBankAccountId")) {
    c.deleteModel("MargCashBank");
  }
  return (c.models.MargCashBank as Model<IMargCashBank>) || c.model<IMargCashBank>("MargCashBank", MargCashBankSchema);
};
export const getMargBillModel = (c: Connection): Model<IMargBill> =>
  (c.models.MargBill as Model<IMargBill>) || c.model<IMargBill>("MargBill", MargBillSchema);
export const getMargVoucherModel = (c: Connection): Model<IMargVoucher> =>
  (c.models.MargVoucher as Model<IMargVoucher>) || c.model<IMargVoucher>("MargVoucher", MargVoucherSchema);
export const getMargReturnModel = (c: Connection): Model<IMargReturn> =>
  (c.models.MargReturn as Model<IMargReturn>) || c.model<IMargReturn>("MargReturn", MargReturnSchema);
export const getMargContraModel = (c: Connection): Model<IMargContra> =>
  (c.models.MargContra as Model<IMargContra>) || c.model<IMargContra>("MargContra", MargContraSchema);

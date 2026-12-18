import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IErpAccount {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  code: string;
  name: string;
  rootType: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  company: string;
  costCenter: string;
  currency: string;
  balance: number;
}
const ErpAccountSchema = new Schema<IErpAccount>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    rootType: { type: String, enum: ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"], required: true },
    company: { type: String, default: "NovaCorp HQ" },
    costCenter: { type: String, default: "Main - HQ" },
    currency: { type: String, default: "INR" },
    balance: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IErpJournalEntry {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  entryNumber: string;
  docType: "JOURNAL" | "SALES_INVOICE" | "PURCHASE_INVOICE" | "PAYMENT" | "SUBSCRIPTION" | "DEFERRED";
  company: string;
  party: string;
  accountName: string;
  debit: number;
  credit: number;
  currency: string;
  taxRegion: "NONE" | "INDIA_GST" | "UAE_VAT" | "SAUDI_ZATCA" | "TDS_TCS";
  taxAmount: number;
  reconciled: boolean;
  status: "DRAFT" | "POSTED" | "PAID" | "OVERDUE";
  postingDate: Date;
}
const ErpJournalEntrySchema = new Schema<IErpJournalEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    entryNumber: { type: String, required: true },
    docType: { type: String, enum: ["JOURNAL", "SALES_INVOICE", "PURCHASE_INVOICE", "PAYMENT", "SUBSCRIPTION", "DEFERRED"], default: "JOURNAL" },
    company: { type: String, default: "NovaCorp HQ" },
    party: { type: String, default: "" },
    accountName: { type: String, required: true },
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    currency: { type: String, default: "INR" },
    taxRegion: { type: String, enum: ["NONE", "INDIA_GST", "UAE_VAT", "SAUDI_ZATCA", "TDS_TCS"], default: "NONE" },
    taxAmount: { type: Number, default: 0 },
    reconciled: { type: Boolean, default: false },
    status: { type: String, enum: ["DRAFT", "POSTED", "PAID", "OVERDUE"], default: "POSTED" },
    postingDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export interface IErpProcurementDoc {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  docNumber: string;
  stage: "MATERIAL_REQUEST" | "SUPPLIER_QUOTATION" | "PURCHASE_ORDER" | "PURCHASE_RECEIPT" | "PURCHASE_INVOICE" | "LANDED_COST";
  supplierName: string;
  itemName: string;
  qty: number;
  unitCost: number;
  freightCost: number;
  totalAmount: number;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "COMPLETED";
}
const ErpProcurementDocSchema = new Schema<IErpProcurementDoc>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    docNumber: { type: String, required: true },
    stage: { type: String, enum: ["MATERIAL_REQUEST", "SUPPLIER_QUOTATION", "PURCHASE_ORDER", "PURCHASE_RECEIPT", "PURCHASE_INVOICE", "LANDED_COST"], default: "PURCHASE_ORDER" },
    supplierName: { type: String, required: true },
    itemName: { type: String, required: true },
    qty: { type: Number, default: 1 },
    unitCost: { type: Number, default: 0 },
    freightCost: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    status: { type: String, enum: ["DRAFT", "SUBMITTED", "APPROVED", "COMPLETED"], default: "SUBMITTED" },
  },
  { timestamps: true }
);

export interface IErpSupplier {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  email: string;
  phone: string;
  rating: number;
  isApproved: boolean;
  onTimeRate: number;
  outstandingPayable: number;
}
const ErpSupplierSchema = new Schema<IErpSupplier>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    rating: { type: Number, default: 4.5 },
    isApproved: { type: Boolean, default: true },
    onTimeRate: { type: Number, default: 95 },
    outstandingPayable: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IErpSalesDoc {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  docNumber: string;
  stage: "QUOTATION" | "PROFORMA" | "SALES_ORDER" | "DELIVERY_NOTE" | "SALES_INVOICE" | "CREDIT_NOTE";
  customerName: string;
  priceList: string;
  itemName: string;
  qty: number;
  rate: number;
  discountPct: number;
  costPrice: number;
  totalAmount: number;
  stockReserved: boolean;
  loyaltyPoints: number;
  status: "DRAFT" | "CONFIRMED" | "DELIVERED" | "PAID";
}
const ErpSalesDocSchema = new Schema<IErpSalesDoc>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    docNumber: { type: String, required: true },
    stage: { type: String, enum: ["QUOTATION", "PROFORMA", "SALES_ORDER", "DELIVERY_NOTE", "SALES_INVOICE", "CREDIT_NOTE"], default: "QUOTATION" },
    customerName: { type: String, required: true },
    priceList: { type: String, default: "Standard Selling" },
    itemName: { type: String, required: true },
    qty: { type: Number, default: 1 },
    rate: { type: Number, default: 0 },
    discountPct: { type: Number, default: 0 },
    costPrice: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    stockReserved: { type: Boolean, default: false },
    loyaltyPoints: { type: Number, default: 0 },
    status: { type: String, enum: ["DRAFT", "CONFIRMED", "DELIVERED", "PAID"], default: "CONFIRMED" },
  },
  { timestamps: true }
);

export interface IErpStockItem {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sku: string;
  name: string;
  barcode: string;
  uom: string;
  warehouse: string;
  qty: number;
  reorderLevel: number;
  valuationRate: number;
  batchNo: string;
  expiryDate?: Date | null;
  attributes: string;
}
const ErpStockItemSchema = new Schema<IErpStockItem>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    barcode: { type: String, default: "" },
    uom: { type: String, default: "Nos" },
    warehouse: { type: String, default: "Main Warehouse" },
    qty: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 10 },
    valuationRate: { type: Number, default: 0 },
    batchNo: { type: String, default: "" },
    expiryDate: { type: Date, default: null },
    attributes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IErpStockEntry {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  entryNumber: string;
  entryType: "RECEIPT" | "ISSUE" | "TRANSFER" | "REPACK" | "RECONCILIATION";
  itemSku: string;
  itemName: string;
  sourceWarehouse: string;
  targetWarehouse: string;
  qty: number;
  valuationAmount: number;
  postingDate: Date;
}
const ErpStockEntrySchema = new Schema<IErpStockEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    entryNumber: { type: String, required: true },
    entryType: { type: String, enum: ["RECEIPT", "ISSUE", "TRANSFER", "REPACK", "RECONCILIATION"], default: "RECEIPT" },
    itemSku: { type: String, required: true },
    itemName: { type: String, required: true },
    sourceWarehouse: { type: String, default: "" },
    targetWarehouse: { type: String, default: "Main Warehouse" },
    qty: { type: Number, required: true },
    valuationAmount: { type: Number, default: 0 },
    postingDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export interface IErpBom {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  bomCode: string;
  finishedItem: string;
  version: string;
  components: { itemName: string; qty: number; rate: number }[];
  scrapPct: number;
  totalCost: number;
  isActive: boolean;
}
const ErpBomSchema = new Schema<IErpBom>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    bomCode: { type: String, required: true },
    finishedItem: { type: String, required: true },
    version: { type: String, default: "v1.0" },
    components: [{ itemName: String, qty: Number, rate: Number }],
    scrapPct: { type: Number, default: 2 },
    totalCost: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IErpWorkOrder {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  workOrderNo: string;
  kind: "PRODUCTION_PLAN" | "WORK_ORDER" | "JOB_CARD" | "SUBCONTRACTING";
  bomCode: string;
  itemToManufacture: string;
  workstation: string;
  qtyPlanned: number;
  qtyCompleted: number;
  downtimeMinutes: number;
  subcontractor: string;
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED";
}
const ErpWorkOrderSchema = new Schema<IErpWorkOrder>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    workOrderNo: { type: String, required: true },
    kind: { type: String, enum: ["PRODUCTION_PLAN", "WORK_ORDER", "JOB_CARD", "SUBCONTRACTING"], default: "WORK_ORDER" },
    bomCode: { type: String, default: "" },
    itemToManufacture: { type: String, required: true },
    workstation: { type: String, default: "Assembly Line 1" },
    qtyPlanned: { type: Number, default: 1 },
    qtyCompleted: { type: Number, default: 0 },
    downtimeMinutes: { type: Number, default: 0 },
    subcontractor: { type: String, default: "" },
    status: { type: String, enum: ["PLANNED", "IN_PROGRESS", "COMPLETED"], default: "PLANNED" },
  },
  { timestamps: true }
);

export interface IErpPosOrder {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  receiptNo: string;
  customerName: string;
  items: { sku: string; name: string; qty: number; rate: number; total: number }[];
  subtotal: number;
  tax: number;
  grandTotal: number;
  payments: { mode: string; amount: number }[];
  isReturn: boolean;
  syncedToStock: boolean;
  syncedToGl: boolean;
}
const ErpPosOrderSchema = new Schema<IErpPosOrder>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    receiptNo: { type: String, required: true },
    customerName: { type: String, default: "Walk-in Customer" },
    items: [{ sku: String, name: String, qty: Number, rate: Number, total: Number }],
    subtotal: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    payments: [{ mode: String, amount: Number }],
    isReturn: { type: Boolean, default: false },
    syncedToStock: { type: Boolean, default: true },
    syncedToGl: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IErpProject {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  code: string;
  name: string;
  customerName: string;
  budget: number;
  actualCost: number;
  billedAmount: number;
  progressPct: number;
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "ON_HOLD";
  milestones: { title: string; dueDate: string; done: boolean }[];
}
const ErpProjectSchema = new Schema<IErpProject>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    customerName: { type: String, default: "" },
    budget: { type: Number, default: 0 },
    actualCost: { type: Number, default: 0 },
    billedAmount: { type: Number, default: 0 },
    progressPct: { type: Number, default: 0 },
    status: { type: String, enum: ["OPEN", "IN_PROGRESS", "COMPLETED", "ON_HOLD"], default: "IN_PROGRESS" },
    milestones: [{ title: String, dueDate: String, done: Boolean }],
  },
  { timestamps: true }
);

export interface IErpTimesheet {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  projectName: string;
  employeeName: string;
  taskTitle: string;
  hours: number;
  isBillable: boolean;
  hourlyRate: number;
  status: "DRAFT" | "APPROVED" | "BILLED";
}
const ErpTimesheetSchema = new Schema<IErpTimesheet>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    projectName: { type: String, required: true },
    employeeName: { type: String, required: true },
    taskTitle: { type: String, required: true },
    hours: { type: Number, required: true },
    isBillable: { type: Boolean, default: true },
    hourlyRate: { type: Number, default: 1000 },
    status: { type: String, enum: ["DRAFT", "APPROVED", "BILLED"], default: "APPROVED" },
  },
  { timestamps: true }
);

export interface IErpAsset {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  assetCode: string;
  name: string;
  category: string;
  location: string;
  custodian: string;
  purchaseCost: number;
  currentValue: number;
  depreciationMethod: "SLM" | "WDV";
  usefulLifeYears: number;
  nextMaintenanceDate: string;
  status: "ACTIVE" | "IN_MAINTENANCE" | "DISPOSED";
}
const ErpAssetSchema = new Schema<IErpAsset>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    assetCode: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, default: "IT & Electronics" },
    location: { type: String, default: "HQ Floor 2" },
    custodian: { type: String, default: "Operations" },
    purchaseCost: { type: Number, default: 0 },
    currentValue: { type: Number, default: 0 },
    depreciationMethod: { type: String, enum: ["SLM", "WDV"], default: "SLM" },
    usefulLifeYears: { type: Number, default: 5 },
    nextMaintenanceDate: { type: String, default: "" },
    status: { type: String, enum: ["ACTIVE", "IN_MAINTENANCE", "DISPOSED"], default: "ACTIVE" },
  },
  { timestamps: true }
);

export interface IErpQualityRecord {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recordNo: string;
  kind: "GOAL" | "SOP" | "REVIEW" | "INSPECTION" | "NON_CONFORMANCE";
  title: string;
  referenceType: "PURCHASE" | "STOCK" | "MANUFACTURING" | "GENERAL";
  referenceNo: string;
  inspectorName: string;
  status: "PASSED" | "FAILED" | "OPEN" | "CLOSED";
  notes: string;
}
const ErpQualityRecordSchema = new Schema<IErpQualityRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    recordNo: { type: String, required: true },
    kind: { type: String, enum: ["GOAL", "SOP", "REVIEW", "INSPECTION", "NON_CONFORMANCE"], default: "INSPECTION" },
    title: { type: String, required: true },
    referenceType: { type: String, enum: ["PURCHASE", "STOCK", "MANUFACTURING", "GENERAL"], default: "GENERAL" },
    referenceNo: { type: String, default: "" },
    inspectorName: { type: String, default: "" },
    status: { type: String, enum: ["PASSED", "FAILED", "OPEN", "CLOSED"], default: "OPEN" },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getErpAccountModel = (c: Connection): Model<IErpAccount> =>
  (c.models.ErpAccount as Model<IErpAccount>) || c.model<IErpAccount>("ErpAccount", ErpAccountSchema);
export const getErpJournalEntryModel = (c: Connection): Model<IErpJournalEntry> =>
  (c.models.ErpJournalEntry as Model<IErpJournalEntry>) || c.model<IErpJournalEntry>("ErpJournalEntry", ErpJournalEntrySchema);
export const getErpProcurementDocModel = (c: Connection): Model<IErpProcurementDoc> =>
  (c.models.ErpProcurementDoc as Model<IErpProcurementDoc>) || c.model<IErpProcurementDoc>("ErpProcurementDoc", ErpProcurementDocSchema);
export const getErpSupplierModel = (c: Connection): Model<IErpSupplier> =>
  (c.models.ErpSupplier as Model<IErpSupplier>) || c.model<IErpSupplier>("ErpSupplier", ErpSupplierSchema);
export const getErpSalesDocModel = (c: Connection): Model<IErpSalesDoc> =>
  (c.models.ErpSalesDoc as Model<IErpSalesDoc>) || c.model<IErpSalesDoc>("ErpSalesDoc", ErpSalesDocSchema);
export const getErpStockItemModel = (c: Connection): Model<IErpStockItem> =>
  (c.models.ErpStockItem as Model<IErpStockItem>) || c.model<IErpStockItem>("ErpStockItem", ErpStockItemSchema);
export const getErpStockEntryModel = (c: Connection): Model<IErpStockEntry> =>
  (c.models.ErpStockEntry as Model<IErpStockEntry>) || c.model<IErpStockEntry>("ErpStockEntry", ErpStockEntrySchema);
export const getErpBomModel = (c: Connection): Model<IErpBom> =>
  (c.models.ErpBom as Model<IErpBom>) || c.model<IErpBom>("ErpBom", ErpBomSchema);
export const getErpWorkOrderModel = (c: Connection): Model<IErpWorkOrder> =>
  (c.models.ErpWorkOrder as Model<IErpWorkOrder>) || c.model<IErpWorkOrder>("ErpWorkOrder", ErpWorkOrderSchema);
export const getErpPosOrderModel = (c: Connection): Model<IErpPosOrder> =>
  (c.models.ErpPosOrder as Model<IErpPosOrder>) || c.model<IErpPosOrder>("ErpPosOrder", ErpPosOrderSchema);
export const getErpProjectModel = (c: Connection): Model<IErpProject> =>
  (c.models.ErpProject as Model<IErpProject>) || c.model<IErpProject>("ErpProject", ErpProjectSchema);
export const getErpTimesheetModel = (c: Connection): Model<IErpTimesheet> =>
  (c.models.ErpTimesheet as Model<IErpTimesheet>) || c.model<IErpTimesheet>("ErpTimesheet", ErpTimesheetSchema);
export const getErpAssetModel = (c: Connection): Model<IErpAsset> =>
  (c.models.ErpAsset as Model<IErpAsset>) || c.model<IErpAsset>("ErpAsset", ErpAssetSchema);
export const getErpQualityRecordModel = (c: Connection): Model<IErpQualityRecord> =>
  (c.models.ErpQualityRecord as Model<IErpQualityRecord>) || c.model<IErpQualityRecord>("ErpQualityRecord", ErpQualityRecordSchema);

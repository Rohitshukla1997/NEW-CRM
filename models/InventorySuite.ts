import { Schema, type Connection, type Model, type Types } from "mongoose";

// 1. Inventory Type (L0-L1)
export interface IInventoryType {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  inventoryTypeName: string;
  description: string;
  isActive: boolean;
  createdById?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryTypeSchema = new Schema<IInventoryType>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    inventoryTypeName: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
InventoryTypeSchema.index({ tenantId: 1, inventoryTypeName: 1 }, { unique: true });

export function getInventoryTypeModel(conn: Connection): Model<IInventoryType> {
  return (
    (conn.models.InventoryType as Model<IInventoryType>) ||
    conn.model<IInventoryType>("InventoryType", InventoryTypeSchema)
  );
}

// 2. Form Builder Config (L0-L1, Department Head wise)
export interface IInventoryFormConfig {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  directorId?: Types.ObjectId | null;
  directorName: string;
  departmentHeadId?: Types.ObjectId | null;
  departmentHeadName: string;
  department: string;
  orgUnitId?: Types.ObjectId | null;
  orgUnitName: string;
  inventoryTypeName: string;
  standardFields: Array<{ fieldKey: string; label: string; type?: string; required: boolean; defaultValue: string }>;
  customFields: Array<{ key: string; label: string; type: string; required: boolean; options: string[] }>;
  createdById?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryFormConfigSchema = new Schema<IInventoryFormConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    directorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    directorName: { type: String, default: "", trim: true },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    departmentHeadName: { type: String, default: "", trim: true },
    department: { type: String, default: "", trim: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    orgUnitName: { type: String, default: "", trim: true },
    inventoryTypeName: { type: String, required: true, trim: true },
    standardFields: {
      type: [
        {
          fieldKey: String,
          label: String,
          type: { type: String, default: "text" },
          required: Boolean,
          defaultValue: String,
        },
      ],
      default: [],
    },
    customFields: {
      type: [
        {
          key: String,
          label: String,
          type: { type: String, default: "text" },
          required: Boolean,
          options: [String],
        },
      ],
      default: [],
    },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getInventoryFormConfigModel(conn: Connection): Model<IInventoryFormConfig> {
  if (
    conn.models.InventoryFormConfig &&
    (!conn.models.InventoryFormConfig.schema.path("departmentHeadId") ||
      !conn.models.InventoryFormConfig.schema.path("directorId"))
  ) {
    conn.deleteModel("InventoryFormConfig");
  }
  return (
    (conn.models.InventoryFormConfig as Model<IInventoryFormConfig>) ||
    conn.model<IInventoryFormConfig>("InventoryFormConfig", InventoryFormConfigSchema)
  );
}

// 3. Product Type (L0-L5 CRUD, L6-L7 Read)
export interface IProductType {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  displayName: string;
  slug: string;
  description: string;
  createdById?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProductTypeSchema = new Schema<IProductType>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    displayName: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: "", trim: true },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
ProductTypeSchema.index({ tenantId: 1, slug: 1 }, { unique: true });

export function getProductTypeModel(conn: Connection): Model<IProductType> {
  return (
    (conn.models.ProductType as Model<IProductType>) ||
    conn.model<IProductType>("ProductType", ProductTypeSchema)
  );
}

// 4. Inventory Product (L0-L7)
export interface IInventoryProduct {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  departmentHeadId?: Types.ObjectId | null;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  createdById?: Types.ObjectId | null;
  uniqueId: string;
  barcodeNumber: string;
  productName: string;
  productType: string;
  inventoryType: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  gstPercent: number;
  customValues: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const InventoryProductSchema = new Schema<IInventoryProduct>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null, index: true },
    department: { type: String, default: "OPERATIONS" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    uniqueId: { type: String, required: true, uppercase: true, trim: true },
    barcodeNumber: { type: String, required: true, trim: true },
    productName: { type: String, required: true, trim: true },
    productType: { type: String, default: "General", trim: true },
    inventoryType: { type: String, default: "Standard", trim: true },
    quantity: { type: Number, default: 0, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    sellingPrice: { type: Number, default: 0, min: 0 },
    gstPercent: { type: Number, default: 18, min: 0 },
    customValues: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);
InventoryProductSchema.index({ tenantId: 1, uniqueId: 1 }, { unique: true });
InventoryProductSchema.index({ tenantId: 1, barcodeNumber: 1 });

export function getInventoryProductModel(conn: Connection): Model<IInventoryProduct> {
  if (
    conn.models.InventoryProduct &&
    !conn.models.InventoryProduct.schema.path("departmentHeadId")
  ) {
    conn.deleteModel("InventoryProduct");
  }
  return (
    (conn.models.InventoryProduct as Model<IInventoryProduct>) ||
    conn.model<IInventoryProduct>("InventoryProduct", InventoryProductSchema)
  );
}

// 5. Stock Movement Ledger
export interface IStockMovement {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  inventoryItemId: Types.ObjectId;
  productName: string;
  type: "In" | "Out" | "Transfer";
  sourceType:
    | "INITIAL_STOCK"
    | "MANUAL_ADD"
    | "MANUAL_ADJUSTMENT"
    | "VENDOR_BILL"
    | "CUSTOMER_DELIVERY"
    | "CUSTOMER_RETURN"
    | "CANCELLED_DELIVERY"
    | "PRODUCT_REPLACEMENT";
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceCode: string;
  reason: string;
  performedById?: Types.ObjectId | null;
  performedByName: string;
  createdAt: Date;
}

const StockMovementSchema = new Schema<IStockMovement>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    inventoryItemId: { type: Schema.Types.ObjectId, ref: "InventoryProduct", required: true, index: true },
    productName: { type: String, required: true },
    type: { type: String, enum: ["In", "Out", "Transfer"], required: true },
    sourceType: { type: String, required: true },
    quantity: { type: Number, required: true },
    previousQuantity: { type: Number, required: true },
    newQuantity: { type: Number, required: true },
    referenceCode: { type: String, default: "" },
    reason: { type: String, default: "" },
    performedById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    performedByName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getStockMovementModel(conn: Connection): Model<IStockMovement> {
  return (
    (conn.models.StockMovement as Model<IStockMovement>) ||
    conn.model<IStockMovement>("StockMovement", StockMovementSchema)
  );
}

// 6. Product Billing / Delivery (L0-L7)
export interface IProductDelivery {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  createdById?: Types.ObjectId | null;
  createdByName: string;
  invoiceNumber: string;
  clientId?: Types.ObjectId | null;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  deliveryAddress: string;
  clientGSTIN: string;
  clientSource: "In-Store" | "Online" | "Advertisement" | "Other";
  deliveryDate: Date;
  items: Array<{
    inventoryItemId: Types.ObjectId;
    productName: string;
    uniqueId: string;
    quantity: number;
    returnedQuantity: number;
    unitPrice: number;
    costPrice: number;
    gstPercent: number;
    cgst: number;
    sgst: number;
    igst: number;
    macIds: string[];
    lineBase: number;
    lineGst: number;
  }>;
  baseAmount: number;
  gstAmount: number;
  discount: number;
  installationCharges: number;
  deliveryCharges: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  modeOfPayment: "Cash" | "UPI" | "Card" | "Bank Transfer" | "Cheque";
  paymentStatus: "Pending" | "Partial" | "Paid" | "Refunded" | "Voided";
  deliveryStatus: "Pending" | "Dispatched" | "Delivered" | "Installed" | "Cancelled" | "Returned";
  returnStatus: "None" | "Partially Returned" | "Returned";
  replacementStatus: "None" | "Partially Replaced" | "Replaced";
  cancellationReason: string;
  payments: Array<{ date: Date; amount: number; mode: string; note?: string; recordedBy: string }>;
  createdAt: Date;
  updatedAt: Date;
}

const ProductDeliverySchema = new Schema<IProductDelivery>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "SALES" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
    invoiceNumber: { type: String, required: true, uppercase: true, trim: true },
    clientId: { type: Schema.Types.ObjectId, ref: "InventoryClient", default: null },
    clientName: { type: String, required: true, trim: true },
    clientPhone: { type: String, default: "", trim: true },
    clientEmail: { type: String, default: "", trim: true },
    deliveryAddress: { type: String, default: "", trim: true },
    clientGSTIN: { type: String, default: "", uppercase: true, trim: true },
    clientSource: {
      type: String,
      enum: ["In-Store", "Online", "Advertisement", "Other"],
      default: "In-Store",
    },
    deliveryDate: { type: Date, default: Date.now },
    items: { type: Schema.Types.Mixed as unknown as never, default: [] },
    baseAmount: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    installationCharges: { type: Number, default: 0 },
    deliveryCharges: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    modeOfPayment: {
      type: String,
      enum: ["Cash", "UPI", "Card", "Bank Transfer", "Cheque"],
      default: "Cash",
    },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Partial", "Paid", "Refunded", "Voided"],
      default: "Pending",
    },
    deliveryStatus: {
      type: String,
      enum: ["Pending", "Dispatched", "Delivered", "Installed", "Cancelled", "Returned"],
      default: "Delivered",
    },
    returnStatus: {
      type: String,
      enum: ["None", "Partially Returned", "Returned"],
      default: "None",
    },
    replacementStatus: {
      type: String,
      enum: ["None", "Partially Replaced", "Replaced"],
      default: "None",
    },
    cancellationReason: { type: String, default: "" },
    payments: { type: Schema.Types.Mixed as unknown as never, default: [] },
  },
  { timestamps: true }
);
ProductDeliverySchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });

export function getProductDeliveryModel(conn: Connection): Model<IProductDelivery> {
  if (
    conn.models.ProductDelivery &&
    !conn.models.ProductDelivery.schema.path("deliveryCharges")
  ) {
    conn.deleteModel("ProductDelivery");
  }
  return (
    (conn.models.ProductDelivery as Model<IProductDelivery>) ||
    conn.model<IProductDelivery>("ProductDelivery", ProductDeliverySchema)
  );
}

// 6b. Sales Return (RTN-*)
export interface ISalesReturn {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  deliveryId: Types.ObjectId;
  clientId?: Types.ObjectId | null;
  returnNumber: string;
  returnedProducts: Array<{
    inventoryId: Types.ObjectId;
    productName: string;
    quantity: number;
    condition: "Functional" | "Defective";
    reason: string;
    amountRefunded: number;
  }>;
  totalRefundAmount: number;
  actualCashRefunded: number;
  debtCancelled: number;
  returnDate: Date;
  createdById?: Types.ObjectId | null;
  createdByName: string;
}

const SalesReturnSchema = new Schema<ISalesReturn>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    deliveryId: { type: Schema.Types.ObjectId, ref: "ProductDelivery", required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: "InventoryClient", default: null },
    returnNumber: { type: String, required: true, unique: true },
    returnedProducts: { type: Schema.Types.Mixed as unknown as never, default: [] },
    totalRefundAmount: { type: Number, default: 0 },
    actualCashRefunded: { type: Number, default: 0 },
    debtCancelled: { type: Number, default: 0 },
    returnDate: { type: Date, default: Date.now },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

export function getSalesReturnModel(conn: Connection): Model<ISalesReturn> {
  return (
    (conn.models.SalesReturn as Model<ISalesReturn>) ||
    conn.model<ISalesReturn>("SalesReturn", SalesReturnSchema)
  );
}

// 6c. Product Replacement (REP-*)
export interface IProductReplacement {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  deliveryId: Types.ObjectId;
  clientId?: Types.ObjectId | null;
  replacementNumber: string;
  returnedProduct: {
    inventoryId: Types.ObjectId;
    productName: string;
    quantity: number;
    condition: "Functional" | "Defective";
    reason: string;
    unitPrice: number;
    totalCreditAmount: number;
  };
  replacementProduct: {
    inventoryId: Types.ObjectId;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalDebitAmount: number;
  };
  priceDifference: number;
  amountCollected: number;
  amountRefunded: number;
  paymentMode: string;
  performedByName: string;
  replacementDate: Date;
}

const ProductReplacementSchema = new Schema<IProductReplacement>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    deliveryId: { type: Schema.Types.ObjectId, ref: "ProductDelivery", required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: "InventoryClient", default: null },
    replacementNumber: { type: String, required: true, unique: true },
    returnedProduct: { type: Schema.Types.Mixed as unknown as never, required: true },
    replacementProduct: { type: Schema.Types.Mixed as unknown as never, required: true },
    priceDifference: { type: Number, default: 0 },
    amountCollected: { type: Number, default: 0 },
    amountRefunded: { type: Number, default: 0 },
    paymentMode: { type: String, default: "Cash" },
    performedByName: { type: String, default: "" },
    replacementDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export function getProductReplacementModel(conn: Connection): Model<IProductReplacement> {
  return (
    (conn.models.ProductReplacement as Model<IProductReplacement>) ||
    conn.model<IProductReplacement>("ProductReplacement", ProductReplacementSchema)
  );
}

// 7. Defective Inventory (L0-L7)
export interface IDefectiveProduct {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  inventoryId?: Types.ObjectId | null;
  productName: string;
  quantity: number;
  symptom: string;
  repairCost: number;
  status: "Quarantined" | "Repaired_Active" | "Scrapped";
  source: "Customer Return" | "In-Store Damage" | "Vendor Return" | "Other";
  sourceReference: string;
  createdById?: Types.ObjectId | null;
  createdByName: string;
  resolvedById?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const DefectiveProductSchema = new Schema<IDefectiveProduct>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    inventoryId: { type: Schema.Types.ObjectId, ref: "InventoryProduct", default: null },
    productName: { type: String, required: true, trim: true },
    quantity: { type: Number, default: 1, min: 1 },
    symptom: { type: String, default: "", trim: true },
    repairCost: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["Quarantined", "Repaired_Active", "Scrapped"],
      default: "Quarantined",
    },
    source: {
      type: String,
      enum: ["Customer Return", "In-Store Damage", "Vendor Return", "Other"],
      default: "In-Store Damage",
    },
    sourceReference: { type: String, default: "" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
    resolvedById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getDefectiveProductModel(conn: Connection): Model<IDefectiveProduct> {
  return (
    (conn.models.DefectiveProduct as Model<IDefectiveProduct>) ||
    conn.model<IDefectiveProduct>("DefectiveProduct", DefectiveProductSchema)
  );
}

// 8. Branch Expenses (L0-L4)
export interface IBranchExpense {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  expenseType: string;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: "Pending" | "Partial" | "Paid";
  description: string;
  expenseDate: Date;
  purchaseBillId?: Types.ObjectId | null;
  isPurchaseExpense: boolean;
  paymentHistory: Array<{ date: Date; amountPaid: number; paymentMode: string; notes: string }>;
  createdById?: Types.ObjectId | null;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const BranchExpenseSchema = new Schema<IBranchExpense>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "OPERATIONS" },
    expenseType: { type: String, required: true, trim: true },
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    paymentStatus: { type: String, enum: ["Pending", "Partial", "Paid"], default: "Pending" },
    description: { type: String, default: "", trim: true },
    expenseDate: { type: Date, default: Date.now },
    purchaseBillId: { type: Schema.Types.ObjectId, ref: "VendorBill", default: null },
    isPurchaseExpense: { type: Boolean, default: false },
    paymentHistory: { type: Schema.Types.Mixed as unknown as never, default: [] },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

export function getBranchExpenseModel(conn: Connection): Model<IBranchExpense> {
  return (
    (conn.models.BranchExpense as Model<IBranchExpense>) ||
    conn.model<IBranchExpense>("BranchExpense", BranchExpenseSchema)
  );
}

// 9. Inventory Client (L0-L6)
export interface IInventoryClient {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  createdById?: Types.ObjectId | null;
  clientName: string;
  phone: string;
  email: string;
  billingAddress: string;
  clientGSTIN: string;
  clientStatus: "ACTIVE" | "INACTIVE" | "BLACKLISTED";
  createdAt: Date;
  updatedAt: Date;
}

const InventoryClientSchema = new Schema<IInventoryClient>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    clientName: { type: String, required: true, trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    billingAddress: { type: String, default: "", trim: true },
    clientGSTIN: { type: String, default: "", uppercase: true, trim: true },
    clientStatus: {
      type: String,
      enum: ["ACTIVE", "INACTIVE", "BLACKLISTED"],
      default: "ACTIVE",
    },
  },
  { timestamps: true }
);

export function getInventoryClientModel(conn: Connection): Model<IInventoryClient> {
  return (
    (conn.models.InventoryClient as Model<IInventoryClient>) ||
    conn.model<IInventoryClient>("InventoryClient", InventoryClientSchema)
  );
}

// 10. Inventory Vendor (L0-L5)
export interface IInventoryVendor {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  createdById?: Types.ObjectId | null;
  vendorName: string;
  vendorGSTIN: string;
  phone: string;
  email: string;
  address: string;
  status: "ACTIVE" | "INACTIVE" | "BLACKLISTED";
  createdAt: Date;
  updatedAt: Date;
}

const InventoryVendorSchema = new Schema<IInventoryVendor>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    vendorName: { type: String, required: true, trim: true },
    vendorGSTIN: { type: String, default: "", uppercase: true, trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    address: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE", "BLACKLISTED"],
      default: "ACTIVE",
    },
  },
  { timestamps: true }
);

export function getInventoryVendorModel(conn: Connection): Model<IInventoryVendor> {
  return (
    (conn.models.InventoryVendor as Model<IInventoryVendor>) ||
    conn.model<IInventoryVendor>("InventoryVendor", InventoryVendorSchema)
  );
}

// 11. Vendor Bill / Purchase Order (L0-L5)
export interface IVendorBill {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  vendorId: Types.ObjectId;
  vendorName: string;
  createdById?: Types.ObjectId | null;
  createdByName: string;
  billNumber: string;
  billDate: Date;
  items: Array<{
    inventoryId: Types.ObjectId;
    productName: string;
    quantityPurchased: number;
    defectivePieces: number;
    costPrice: number;
    gstPercent: number;
  }>;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: "Pending" | "Partial" | "Paid";
  billStatus: "ACTIVE" | "VOIDED";
  purchaseExpense: boolean;
  branchExpenseId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const VendorBillSchema = new Schema<IVendorBill>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    vendorId: { type: Schema.Types.ObjectId, ref: "InventoryVendor", required: true, index: true },
    vendorName: { type: String, required: true },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
    billNumber: { type: String, required: true, uppercase: true, trim: true },
    billDate: { type: Date, default: Date.now },
    items: { type: Schema.Types.Mixed as unknown as never, default: [] },
    totalAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ["Pending", "Partial", "Paid"], default: "Pending" },
    billStatus: { type: String, enum: ["ACTIVE", "VOIDED"], default: "ACTIVE" },
    purchaseExpense: { type: Boolean, default: false },
    branchExpenseId: { type: Schema.Types.ObjectId, ref: "BranchExpense", default: null },
  },
  { timestamps: true }
);
VendorBillSchema.index({ tenantId: 1, vendorId: 1, billNumber: 1 }, { unique: true });

export function getVendorBillModel(conn: Connection): Model<IVendorBill> {
  return (
    (conn.models.VendorBill as Model<IVendorBill>) ||
    conn.model<IVendorBill>("VendorBill", VendorBillSchema)
  );
}

// 12. Shopify Integration (L3-L4)
export interface IShopifyConfig {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ownerId: Types.ObjectId;
  orgUnitId?: Types.ObjectId | null;
  storeDomain: string;
  clientId: string;
  encryptedSecret: string;
  webhookUrl: string;
  status: "CONNECTED" | "DISCONNECTED";
  syncedOrdersCount: number;
  lastSyncedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ShopifyConfigSchema = new Schema<IShopifyConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    storeDomain: { type: String, default: "", trim: true },
    clientId: { type: String, default: "", trim: true },
    encryptedSecret: { type: String, default: "" },
    webhookUrl: { type: String, default: "" },
    status: { type: String, enum: ["CONNECTED", "DISCONNECTED"], default: "DISCONNECTED" },
    syncedOrdersCount: { type: Number, default: 0 },
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
ShopifyConfigSchema.index({ tenantId: 1, ownerId: 1 }, { unique: true });

export function getShopifyConfigModel(conn: Connection): Model<IShopifyConfig> {
  return (
    (conn.models.ShopifyConfig as Model<IShopifyConfig>) ||
    conn.model<IShopifyConfig>("ShopifyConfig", ShopifyConfigSchema)
  );
}

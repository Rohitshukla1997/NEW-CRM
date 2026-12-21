import { Schema, type Connection, type Model, type Types } from "mongoose";

export type MargStockMovementType =
  | "OPENING_STOCK"
  | "PURCHASE_INWARD"
  | "SALES_OUTWARD"
  | "SALES_RETURN_INWARD"
  | "PURCHASE_RETURN_OUTWARD"
  | "STOCK_ADJUSTMENT"
  | "STOCK_TRANSFER"
  | "DAMAGE"
  | "EXPIRY"
  | "PHYSICAL_RECONCILIATION";

export interface IMargStockBatch {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  itemId: Types.ObjectId;
  batchNo: string;
  expiryDate?: Date | null;
  warehouse: string;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  availableQty: number;
  reservedQty: number;
  isActive: boolean;
}

const MargStockBatchSchema = new Schema<IMargStockBatch>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: "MargItem", required: true, index: true },
    batchNo: { type: String, default: "DEFAULT", trim: true },
    expiryDate: { type: Date, default: null, index: true },
    warehouse: { type: String, default: "MAIN", trim: true },
    mrp: { type: Number, default: 0 },
    purchaseRate: { type: Number, default: 0 },
    saleRate: { type: Number, default: 0 },
    availableQty: { type: Number, default: 0 },
    reservedQty: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

MargStockBatchSchema.index(
  { tenantId: 1, companyId: 1, itemId: 1, batchNo: 1, warehouse: 1 },
  { unique: true }
);

export interface IMargStockMovement {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  itemId: Types.ObjectId;
  itemCode: string;
  itemName: string;
  batchId?: Types.ObjectId | null;
  batchNo: string;
  warehouse: string;
  movementType: MargStockMovementType;
  movementDate: Date;
  qtyIn: number;
  qtyOut: number;
  rate: number;
  value: number;
  balanceQty: number;
  valuationMethod: "FIFO" | "WEIGHTED_AVG";
  sourceDocId?: Types.ObjectId | null;
  sourceDocType: string;
  sourceDocNo: string;
  notes: string;
  createdById: string;
}

const MargStockMovementSchema = new Schema<IMargStockMovement>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: "MargItem", required: true, index: true },
    itemCode: { type: String, default: "" },
    itemName: { type: String, required: true },
    batchId: { type: Schema.Types.ObjectId, ref: "MargStockBatch", default: null },
    batchNo: { type: String, default: "DEFAULT" },
    warehouse: { type: String, default: "MAIN" },
    movementType: {
      type: String,
      enum: [
        "OPENING_STOCK",
        "PURCHASE_INWARD",
        "SALES_OUTWARD",
        "SALES_RETURN_INWARD",
        "PURCHASE_RETURN_OUTWARD",
        "STOCK_ADJUSTMENT",
        "STOCK_TRANSFER",
        "DAMAGE",
        "EXPIRY",
        "PHYSICAL_RECONCILIATION",
      ],
      required: true,
      index: true,
    },
    movementDate: { type: Date, default: Date.now, index: true },
    qtyIn: { type: Number, default: 0, min: 0 },
    qtyOut: { type: Number, default: 0, min: 0 },
    rate: { type: Number, default: 0, min: 0 },
    value: { type: Number, default: 0, min: 0 },
    balanceQty: { type: Number, required: true },
    valuationMethod: { type: String, enum: ["FIFO", "WEIGHTED_AVG"], default: "FIFO" },
    sourceDocId: { type: Schema.Types.ObjectId, default: null, index: true },
    sourceDocType: { type: String, default: "MANUAL" },
    sourceDocNo: { type: String, default: "" },
    notes: { type: String, default: "" },
    createdById: { type: String, required: true },
  },
  { timestamps: true }
);

MargStockMovementSchema.index({ tenantId: 1, companyId: 1, itemId: 1, movementDate: -1 });

export const getMargStockBatchModel = (c: Connection): Model<IMargStockBatch> =>
  (c.models.MargStockBatch as Model<IMargStockBatch>) ||
  c.model<IMargStockBatch>("MargStockBatch", MargStockBatchSchema);

export const getMargStockMovementModel = (c: Connection): Model<IMargStockMovement> =>
  (c.models.MargStockMovement as Model<IMargStockMovement>) ||
  c.model<IMargStockMovement>("MargStockMovement", MargStockMovementSchema);

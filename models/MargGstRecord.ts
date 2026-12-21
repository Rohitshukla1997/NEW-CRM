import { Schema, type Connection, type Model, type Types } from "mongoose";

export type GstSupplyType = "REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED";
export type GstRegisterDirection = "OUTPUT" | "INPUT";

export interface IMargGstRecord {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId: Types.ObjectId;
  financialYearId?: Types.ObjectId | null;
  direction: GstRegisterDirection;
  docType: "SALES" | "PURCHASE" | "CREDIT_NOTE" | "DEBIT_NOTE";
  sourceDocId: Types.ObjectId;
  docNo: string;
  docDate: Date;
  partyId?: Types.ObjectId | null;
  partyName: string;
  partyGstin: string;
  placeOfSupply: string;
  supplyType: GstSupplyType;
  isRcm: boolean;
  isReversed: boolean;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
  invoiceTotal: number;
  hsnSummary: {
    hsnCode: string;
    qty: number;
    taxableAmount: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    cessAmount: number;
  }[];
}

const MargGstRecordSchema = new Schema<IMargGstRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", required: true, index: true },
    financialYearId: { type: Schema.Types.ObjectId, ref: "MargFinancialYear", default: null, index: true },
    direction: { type: String, enum: ["OUTPUT", "INPUT"], required: true, index: true },
    docType: { type: String, enum: ["SALES", "PURCHASE", "CREDIT_NOTE", "DEBIT_NOTE"], required: true },
    sourceDocId: { type: Schema.Types.ObjectId, required: true, index: true },
    docNo: { type: String, required: true },
    docDate: { type: Date, required: true, index: true },
    partyId: { type: Schema.Types.ObjectId, ref: "MargLedger", default: null },
    partyName: { type: String, required: true },
    partyGstin: { type: String, default: "" },
    placeOfSupply: { type: String, default: "" },
    supplyType: {
      type: String,
      enum: ["REGULAR", "SEZ", "EXPORT", "EXEMPT", "NIL_RATED"],
      default: "REGULAR",
    },
    isRcm: { type: Boolean, default: false },
    isReversed: { type: Boolean, default: false, index: true },
    taxableAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    cessAmount: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },
    invoiceTotal: { type: Number, default: 0 },
    hsnSummary: [
      {
        hsnCode: { type: String, default: "" },
        qty: { type: Number, default: 0 },
        taxableAmount: { type: Number, default: 0 },
        cgstAmount: { type: Number, default: 0 },
        sgstAmount: { type: Number, default: 0 },
        igstAmount: { type: Number, default: 0 },
        cessAmount: { type: Number, default: 0 },
      },
    ],
  },
  { timestamps: true }
);

MargGstRecordSchema.index({ tenantId: 1, companyId: 1, sourceDocId: 1, docType: 1 }, { unique: true });

export const getMargGstRecordModel = (c: Connection): Model<IMargGstRecord> =>
  (c.models.MargGstRecord as Model<IMargGstRecord>) ||
  c.model<IMargGstRecord>("MargGstRecord", MargGstRecordSchema);

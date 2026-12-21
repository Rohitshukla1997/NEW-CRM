import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IMargProformaLine {
  itemId?: Types.ObjectId | null;
  itemName: string;
  code: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstPct: number;
  amount: number;
}

export interface IMargProforma {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  companyId?: Types.ObjectId | null;
  docNo: string;
  docType: "PROFORMA" | "QUOTATION";
  docDate: Date;
  ledgerId: Types.ObjectId;
  ledgerName: string;
  items: IMargProformaLine[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  notes: string;
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CONVERTED";
  expiryDate?: Date | null;
  convertedToType: "" | "SALES" | "PURCHASE";
  convertedBillId?: Types.ObjectId | null;
  convertedBillNo: string;
}

const MargProformaSchema = new Schema<IMargProforma>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "MargCompany", default: null, index: true },
    docNo: { type: String, required: true },
    docType: { type: String, enum: ["PROFORMA", "QUOTATION"], default: "PROFORMA", index: true },
    docDate: { type: Date, default: Date.now },
    ledgerId: { type: Schema.Types.ObjectId, ref: "MargLedger", required: true },
    ledgerName: { type: String, required: true },
    items: [
      {
        itemId: { type: Schema.Types.ObjectId, ref: "MargItem", default: null },
        itemName: { type: String, required: true },
        code: { type: String, default: "" },
        qty: { type: Number, required: true },
        rate: { type: Number, required: true },
        discountPct: { type: Number, default: 0 },
        gstPct: { type: Number, default: 18 },
        amount: { type: Number, required: true },
      },
    ],
    subtotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CONVERTED"], default: "DRAFT" },
    expiryDate: { type: Date, default: null },
    convertedToType: { type: String, enum: ["", "SALES", "PURCHASE"], default: "" },
    convertedBillId: { type: Schema.Types.ObjectId, ref: "MargBill", default: null },
    convertedBillNo: { type: String, default: "" },
  },
  { timestamps: true }
);

export const getMargProformaModel = (c: Connection): Model<IMargProforma> =>
  (c.models.MargProforma as Model<IMargProforma>) ||
  c.model<IMargProforma>("MargProforma", MargProformaSchema);

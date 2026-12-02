import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IProduct {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sku: string;
  name: string;
  category: "HARDWARE" | "SOFTWARE" | "SUBSCRIPTION";
  unitPrice: number;
  gstRate: number; // e.g., 18
  hsnCode: string;
  stockQty: number;
  warehouse: string;
}

const ProductSchema = new Schema<IProduct>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    sku: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["HARDWARE", "SOFTWARE", "SUBSCRIPTION"],
      default: "HARDWARE",
    },
    unitPrice: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, default: 18 },
    hsnCode: { type: String, default: "8526" },
    stockQty: { type: Number, default: 0, min: 0 },
    warehouse: { type: String, default: "Mumbai Central" },
  },
  { timestamps: true }
);

ProductSchema.index({ tenantId: 1, sku: 1 }, { unique: true });

export function getProductModel(conn: Connection): Model<IProduct> {
  return (conn.models.Product as Model<IProduct>) || conn.model<IProduct>("Product", ProductSchema);
}

export interface ISalesOrder {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  orderNumber: string;
  source: "DIRECT" | "MANUAL" | "AMAZON" | "FLIPKART" | "SHOPIFY" | "SOCIAL";
  customerName: string;
  sku: string;
  qty: number;
  totalAmount: number;
  fulfillmentStatus:
    | "TO_ACCEPT"
    | "TO_PACK"
    | "TO_DISPATCH"
    | "IN_TRANSIT"
    | "COMPLETED"
    | "CANCELLED_RETURN";
  createdAt: Date;
}

const SalesOrderSchema = new Schema<ISalesOrder>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    orderNumber: { type: String, required: true, uppercase: true },
    source: {
      type: String,
      enum: ["DIRECT", "MANUAL", "AMAZON", "FLIPKART", "SHOPIFY", "SOCIAL"],
      default: "DIRECT",
    },
    customerName: { type: String, required: true },
    sku: { type: String, required: true },
    qty: { type: Number, default: 1, min: 1 },
    totalAmount: { type: Number, required: true, min: 0 },
    fulfillmentStatus: {
      type: String,
      enum: [
        "TO_ACCEPT",
        "TO_PACK",
        "TO_DISPATCH",
        "IN_TRANSIT",
        "COMPLETED",
        "CANCELLED_RETURN",
      ],
      default: "TO_ACCEPT",
    },
  },
  { timestamps: true }
);

export function getSalesOrderModel(conn: Connection): Model<ISalesOrder> {
  return (
    (conn.models.SalesOrder as Model<ISalesOrder>) ||
    conn.model<ISalesOrder>("SalesOrder", SalesOrderSchema)
  );
}

export interface IInvoice {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  invoiceNumber: string;
  invoiceType: "AUTO_ORDER" | "MANUAL_INVOICE";
  customerName: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  grandTotal: number;
  paymentMode: "CASH" | "UPI" | "CARD" | "BANK_TRANSFER";
  paymentStatus: "PAID" | "PENDING" | "REFUNDED";
  macIds: string[];
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
}

const InvoiceSchema = new Schema<IInvoice>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    invoiceNumber: { type: String, required: true, uppercase: true },
    invoiceType: {
      type: String,
      enum: ["AUTO_ORDER", "MANUAL_INVOICE"],
      default: "MANUAL_INVOICE",
    },
    customerName: { type: String, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    paymentMode: {
      type: String,
      enum: ["CASH", "UPI", "CARD", "BANK_TRANSFER"],
      default: "UPI",
    },
    paymentStatus: {
      type: String,
      enum: ["PAID", "PENDING", "REFUNDED"],
      default: "PAID",
    },
    macIds: { type: [String], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getInvoiceModel(conn: Connection): Model<IInvoice> {
  return (conn.models.Invoice as Model<IInvoice>) || conn.model<IInvoice>("Invoice", InvoiceSchema);
}

export interface ISupportTicket {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ticketNumber: string;
  kind: "INSTALLATION" | "SUPPORT";
  customerName: string;
  subject: string;
  technicianType: "INHOUSE" | "3RD_PARTY";
  assigneeName: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  createdAt: Date;
}

const SupportTicketSchema = new Schema<ISupportTicket>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ticketNumber: { type: String, required: true, uppercase: true },
    kind: { type: String, enum: ["INSTALLATION", "SUPPORT"], default: "SUPPORT" },
    customerName: { type: String, required: true },
    subject: { type: String, required: true },
    technicianType: { type: String, enum: ["INHOUSE", "3RD_PARTY"], default: "INHOUSE" },
    assigneeName: { type: String, default: "Amit Kumar" },
    status: { type: String, enum: ["OPEN", "IN_PROGRESS", "RESOLVED"], default: "OPEN" },
  },
  { timestamps: true }
);

export function getSupportTicketModel(conn: Connection): Model<ISupportTicket> {
  return (
    (conn.models.SupportTicket as Model<ISupportTicket>) ||
    conn.model<ISupportTicket>("SupportTicket", SupportTicketSchema)
  );
}

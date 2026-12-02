import { Schema, type Connection, type Model, type Types } from "mongoose";

export type LeadStage =
  | "New"
  | "Qualified"
  | "Proposal"
  | "Won"
  | "Lost";

export interface ILead {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  leadCode: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  value: number;
  status: LeadStage;
  source: string;
  score: number;
  metaLeadId?: string;
  slaDueAt: Date;
  ownerName: string;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const LeadSchema = new Schema<ILead>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    leadCode: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    company: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: "" },
    value: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["New", "Qualified", "Proposal", "Won", "Lost"],
      default: "New",
    },
    source: { type: String, default: "Manual Entry" },
    score: { type: Number, default: 50, min: 0, max: 100 },
    metaLeadId: { type: String, default: undefined },
    slaDueAt: { type: Date, required: true },
    ownerName: { type: String, default: "Admin User" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

LeadSchema.index({ tenantId: 1, leadCode: 1 }, { unique: true });
LeadSchema.index({ tenantId: 1, email: 1 });

export function getLeadModel(conn: Connection): Model<ILead> {
  return (conn.models.Lead as Model<ILead>) || conn.model<ILead>("Lead", LeadSchema);
}

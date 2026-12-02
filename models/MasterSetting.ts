import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IHoliday {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  date: string; // YYYY-MM-DD
  type: "NATIONAL" | "COMPANY" | "REGIONAL";
  createdAt: Date;
}

const HolidaySchema = new Schema<IHoliday>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    date: { type: String, required: true },
    type: { type: String, enum: ["NATIONAL", "COMPANY", "REGIONAL"], default: "COMPANY" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getHolidayModel(conn: Connection): Model<IHoliday> {
  return (conn.models.Holiday as Model<IHoliday>) || conn.model<IHoliday>("Holiday", HolidaySchema);
}

export interface INumberSequence {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  docType: string;
  prefix: string;
  nextNumber: number;
  padding: number;
  updatedAt: Date;
}

const NumberSequenceSchema = new Schema<INumberSequence>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    docType: { type: String, required: true, uppercase: true, trim: true },
    prefix: { type: String, required: true, uppercase: true, trim: true },
    nextNumber: { type: Number, default: 1001, min: 1 },
    padding: { type: Number, default: 4, min: 2, max: 8 },
  },
  { timestamps: true }
);

NumberSequenceSchema.index({ tenantId: 1, docType: 1 }, { unique: true });

export function getNumberSequenceModel(conn: Connection): Model<INumberSequence> {
  return (
    (conn.models.NumberSequence as Model<INumberSequence>) ||
    conn.model<INumberSequence>("NumberSequence", NumberSequenceSchema)
  );
}

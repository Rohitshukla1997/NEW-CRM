import { Schema, type Connection, type Model } from "mongoose";

export interface ITenant {
  _id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  plan: string;
  enabledModules: string[];
  createdAt: Date;
  updatedAt: Date;
}

const TenantSchema = new Schema<ITenant>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ["ACTIVE", "SUSPENDED"], default: "ACTIVE" },
    plan: { type: String, default: "ENTERPRISE" },
    enabledModules: { type: [String], default: [] },
  },
  { timestamps: true }
);

export function getTenantModel(conn: Connection): Model<ITenant> {
  return (conn.models.Tenant as Model<ITenant>) || conn.model<ITenant>("Tenant", TenantSchema);
}

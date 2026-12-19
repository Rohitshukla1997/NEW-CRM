import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IOrgUnit {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  organizationName: string;
  companyId?: Types.ObjectId | null;
  companyName?: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const OrgUnitSchema = new Schema<IOrgUnit>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    organizationName: { type: String, required: true, trim: true, default: "" },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
    companyName: { type: String, trim: true, default: "" },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

OrgUnitSchema.index(
  { tenantId: 1, organizationName: 1, companyId: 1, name: 1 },
  { unique: true }
);

export function getOrgUnitModel(conn: Connection): Model<IOrgUnit> {
  if (
    conn.models.OrgUnit &&
    (!conn.models.OrgUnit.schema.path("organizationName") ||
      !conn.models.OrgUnit.schema.path("companyId") ||
      conn.models.OrgUnit.schema.path("code") ||
      conn.models.OrgUnit.schema.path("unitType"))
  ) {
    conn.deleteModel("OrgUnit");
  }
  return (conn.models.OrgUnit as Model<IOrgUnit>) || conn.model<IOrgUnit>("OrgUnit", OrgUnitSchema);
}

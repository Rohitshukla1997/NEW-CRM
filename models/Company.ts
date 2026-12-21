import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ICompany {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  organizationName: string;
  name: string;
  code?: string;
  primaryCeoId?: Types.ObjectId | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CompanySchema = new Schema<ICompany>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    organizationName: { type: String, required: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: "" },
    primaryCeoId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

CompanySchema.index({ tenantId: 1, organizationName: 1, name: 1 }, { unique: true });

export function getCompanyModel(conn: Connection): Model<ICompany> {
  if (
    conn.models.Company &&
    !conn.models.Company.schema.path("primaryCeoId")
  ) {
    conn.deleteModel("Company");
  }
  return (conn.models.Company as Model<ICompany>) || conn.model<ICompany>("Company", CompanySchema);
}

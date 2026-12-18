import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ICrmTechnician {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  mobile: string;
  email: string;
  location: string;
  createdById?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const CrmTechnicianSchema = new Schema<ICrmTechnician>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, default: "", trim: true },
    location: { type: String, default: "", trim: true },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

CrmTechnicianSchema.index({ tenantId: 1, name: 1 });

export function getCrmTechnicianModel(conn: Connection): Model<ICrmTechnician> {
  return (
    (conn.models.CrmTechnician as Model<ICrmTechnician>) ||
    conn.model<ICrmTechnician>("CrmTechnician", CrmTechnicianSchema)
  );
}

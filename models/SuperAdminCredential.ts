import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ISuperAdminCredential {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  username: string;
  email: string;
  name: string;
  password: string;
  roleCode: string;
  roleTitle: string;
  tokenVersion: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SuperAdminCredentialSchema = new Schema<ISuperAdminCredential>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    password: { type: String, required: true },
    roleCode: { type: String, default: "SUPERADMIN", uppercase: true },
    roleTitle: { type: String, default: "Super Administrator" },
    tokenVersion: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: "superadmin_credentials",
  }
);

export function getSuperAdminCredentialModel(
  conn: Connection
): Model<ISuperAdminCredential> {
  return (
    (conn.models.SuperAdminCredential as Model<ISuperAdminCredential>) ||
    conn.model<ISuperAdminCredential>(
      "SuperAdminCredential",
      SuperAdminCredentialSchema
    )
  );
}

import { Schema, type Connection, type Model, type Types } from "mongoose";
import type { DepartmentCode, HierarchyTier } from "@/types/auth.types";

export interface IUser {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  /** AES-encrypted copy for SuperAdmin credential reveal; never selected by default. */
  passwordEncrypted?: string;
  roleCode: string;
  roleTitle: string;
  department: DepartmentCode;
  tier: HierarchyTier;
  hierarchyLevel: number;
  orgUnitId?: Types.ObjectId | null;
  orgUnitName?: string;
  companyId?: Types.ObjectId | null;
  companyName?: string;
  managerId?: Types.ObjectId | null;
  employeeId?: string;
  mobile?: string;
  teamName?: string;
  mustChangePassword?: boolean;
  allowedModules: string[];
  tokenVersion: number;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    passwordEncrypted: { type: String, default: "", select: false },
    roleCode: { type: String, required: true, uppercase: true, trim: true },
    roleTitle: { type: String, required: true, trim: true },
    department: { type: String, required: true },
    tier: { type: String, required: true },
    hierarchyLevel: { type: Number, required: true, min: 0, max: 10 },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    orgUnitName: { type: String, default: "" },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
    companyName: { type: String, trim: true, default: "" },
    managerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    employeeId: { type: String, trim: true, uppercase: true, sparse: true },
    mobile: { type: String, trim: true, default: "" },
    teamName: { type: String, trim: true, default: "" },
    mustChangePassword: { type: Boolean, default: false },
    allowedModules: { type: [String], default: [] },
    tokenVersion: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getUserModel(conn: Connection): Model<IUser> {
  if (
    conn.models.User &&
    (!conn.models.User.schema.path("employeeId") ||
      !conn.models.User.schema.path("passwordEncrypted") ||
      !conn.models.User.schema.path("companyId"))
  ) {
    conn.deleteModel("User");
  }
  return (conn.models.User as Model<IUser>) || conn.model<IUser>("User", UserSchema);
}

import { Schema, type Connection, type Model, type Types } from "mongoose";
import type { DepartmentCode, PolicyAction, PolicyScope } from "@/types/auth.types";

export interface IRole {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  code: string;
  title: string;
  department: DepartmentCode;
  hierarchyLevel: number;
  isSystemTemplate: boolean;
  defaultActions: PolicyAction[];
  defaultScope: PolicyScope;
  createdAt: Date;
  updatedAt: Date;
}

const RoleSchema = new Schema<IRole>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    department: { type: String, required: true },
    hierarchyLevel: { type: Number, required: true, min: 0, max: 10 },
    isSystemTemplate: { type: Boolean, default: false },
    defaultActions: { type: [String], default: ["read", "list"] },
    defaultScope: { type: String, default: "department" },
  },
  { timestamps: true }
);

RoleSchema.index({ tenantId: 1, code: 1 }, { unique: true });

export function getRoleModel(conn: Connection): Model<IRole> {
  return (conn.models.Role as Model<IRole>) || conn.model<IRole>("Role", RoleSchema);
}

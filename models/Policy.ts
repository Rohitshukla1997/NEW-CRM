import { Schema, type Connection, type Model, type Types } from "mongoose";
import type { PolicyAction, PolicyScope } from "@/types/auth.types";

export interface IPolicy {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  roleCode: string;
  resourceType: string;
  actions: PolicyAction[];
  scope: PolicyScope;
  effect: "ALLOW" | "DENY";
  maskedFields: string[];
  maxAmount?: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PolicySchema = new Schema<IPolicy>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    roleCode: { type: String, required: true, uppercase: true, trim: true },
    resourceType: { type: String, required: true, trim: true },
    actions: { type: [String], required: true },
    scope: { type: String, required: true },
    effect: { type: String, enum: ["ALLOW", "DENY"], default: "ALLOW" },
    maskedFields: { type: [String], default: [] },
    maxAmount: { type: Number },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export function getPolicyModel(conn: Connection): Model<IPolicy> {
  return (conn.models.Policy as Model<IPolicy>) || conn.model<IPolicy>("Policy", PolicySchema);
}

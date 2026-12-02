import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IDelegation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  delegatorId: Types.ObjectId;
  delegateId: Types.ObjectId;
  roleCode: string;
  validFrom: Date;
  validTo: Date;
  reason: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DelegationSchema = new Schema<IDelegation>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    delegatorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    delegateId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    roleCode: { type: String, required: true, uppercase: true },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true },
    reason: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export function getDelegationModel(conn: Connection): Model<IDelegation> {
  return (
    (conn.models.Delegation as Model<IDelegation>) ||
    conn.model<IDelegation>("Delegation", DelegationSchema)
  );
}

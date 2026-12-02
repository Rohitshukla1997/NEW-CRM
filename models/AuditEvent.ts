import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IAuditEvent {
  _id: Types.ObjectId;
  tenantId?: Types.ObjectId | null;
  actorId?: Types.ObjectId | null;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  decision: "ALLOW" | "DENY";
  reason: string;
  correlationId: string;
  ip?: string;
  createdAt: Date;
}

const AuditEventSchema = new Schema<IAuditEvent>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", default: null, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorEmail: { type: String, default: "" },
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: "" },
    decision: { type: String, enum: ["ALLOW", "DENY"], required: true },
    reason: { type: String, required: true },
    correlationId: { type: String, required: true, index: true },
    ip: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getAuditEventModel(conn: Connection): Model<IAuditEvent> {
  return (
    (conn.models.AuditEvent as Model<IAuditEvent>) ||
    conn.model<IAuditEvent>("AuditEvent", AuditEventSchema)
  );
}

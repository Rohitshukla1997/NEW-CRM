import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ITask {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  title: string;
  description: string;
  department: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";
  assigneeName: string;
  dueAt: Date;
  proofConfig: {
    requireImage: boolean;
    requireAudio: boolean;
    requireVideo: boolean;
  };
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const TaskSchema = new Schema<ITask>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    department: { type: String, default: "OPERATIONS" },
    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      default: "MEDIUM",
    },
    status: {
      type: String,
      enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "OVERDUE", "CANCELLED"],
      default: "PENDING",
    },
    assigneeName: { type: String, default: "Field Staff" },
    dueAt: { type: Date, required: true },
    proofConfig: {
      requireImage: { type: Boolean, default: false },
      requireAudio: { type: Boolean, default: false },
      requireVideo: { type: Boolean, default: false },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export function getTaskModel(conn: Connection): Model<ITask> {
  return (conn.models.Task as Model<ITask>) || conn.model<ITask>("Task", TaskSchema);
}

export interface IQrCheckpoint {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  code: string;
  locationName: string;
  questions: string[];
  isActive: boolean;
  createdAt: Date;
}

const QrCheckpointSchema = new Schema<IQrCheckpoint>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    locationName: { type: String, required: true, trim: true },
    questions: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

QrCheckpointSchema.index({ tenantId: 1, code: 1 }, { unique: true });

export function getQrCheckpointModel(conn: Connection): Model<IQrCheckpoint> {
  return (
    (conn.models.QrCheckpoint as Model<IQrCheckpoint>) ||
    conn.model<IQrCheckpoint>("QrCheckpoint", QrCheckpointSchema)
  );
}

export interface IScanLog {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  checkpointCode: string;
  locationName: string;
  scannedBy: string;
  lat?: number;
  lng?: number;
  notes: string;
  scannedAt: Date;
}

const ScanLogSchema = new Schema<IScanLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    checkpointCode: { type: String, required: true },
    locationName: { type: String, required: true },
    scannedBy: { type: String, required: true },
    lat: { type: Number },
    lng: { type: Number },
    notes: { type: String, default: "" },
    scannedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export function getScanLogModel(conn: Connection): Model<IScanLog> {
  return (
    (conn.models.ScanLog as Model<IScanLog>) ||
    conn.model<IScanLog>("ScanLog", ScanLogSchema)
  );
}

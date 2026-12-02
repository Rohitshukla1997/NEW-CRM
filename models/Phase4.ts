import { Schema, type Connection, type Model, type Types } from "mongoose";

// Stored in dedicated emp_telemetry database (never mixed with financial tables)
export interface ITelemetryEvent {
  _id: Types.ObjectId;
  tenantId: string;
  deviceId: string;
  imei: string;
  vehicleOrAsset: string;
  lat: number;
  lng: number;
  speedKmh: number;
  overspeedAlert: boolean;
  recordedAt: Date;
}

const TelemetryEventSchema = new Schema<ITelemetryEvent>(
  {
    tenantId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true, uppercase: true },
    imei: { type: String, required: true },
    vehicleOrAsset: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    speedKmh: { type: Number, default: 0 },
    overspeedAlert: { type: Boolean, default: false },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export function getTelemetryEventModel(conn: Connection): Model<ITelemetryEvent> {
  return (
    (conn.models.TelemetryEvent as Model<ITelemetryEvent>) ||
    conn.model<ITelemetryEvent>("TelemetryEvent", TelemetryEventSchema)
  );
}

// Stored in emp_core
export interface ISubscription {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  customerName: string;
  planName: string;
  seatsOrDevices: number;
  mrrAmount: number;
  renewalDate: string;
  status: "ACTIVE" | "EXPIRING_SOON" | "CANCELLED";
}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    customerName: { type: String, required: true },
    planName: { type: String, required: true },
    seatsOrDevices: { type: Number, default: 1, min: 1 },
    mrrAmount: { type: Number, required: true, min: 0 },
    renewalDate: { type: String, required: true },
    status: {
      type: String,
      enum: ["ACTIVE", "EXPIRING_SOON", "CANCELLED"],
      default: "ACTIVE",
    },
  },
  { timestamps: true }
);

export function getSubscriptionModel(conn: Connection): Model<ISubscription> {
  return (
    (conn.models.Subscription as Model<ISubscription>) ||
    conn.model<ISubscription>("Subscription", SubscriptionSchema)
  );
}

export interface IProjectIssue {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  issueKey: string;
  projectName: string;
  title: string;
  issueType: "EPIC" | "STORY" | "TASK" | "BUG";
  assigneeName: string;
  sprintName: string;
  status: "BACKLOG" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
}

const ProjectIssueSchema = new Schema<IProjectIssue>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    issueKey: { type: String, required: true, uppercase: true },
    projectName: { type: String, default: "NovaCRM Core" },
    title: { type: String, required: true },
    issueType: {
      type: String,
      enum: ["EPIC", "STORY", "TASK", "BUG"],
      default: "TASK",
    },
    assigneeName: { type: String, default: "Devika Joshi" },
    sprintName: { type: String, default: "Sprint 14" },
    status: {
      type: String,
      enum: ["BACKLOG", "IN_PROGRESS", "IN_REVIEW", "DONE"],
      default: "IN_PROGRESS",
    },
  },
  { timestamps: true }
);

export function getProjectIssueModel(conn: Connection): Model<IProjectIssue> {
  return (
    (conn.models.ProjectIssue as Model<IProjectIssue>) ||
    conn.model<IProjectIssue>("ProjectIssue", ProjectIssueSchema)
  );
}

export interface ILegalContract {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  contractNumber: string;
  title: string;
  counterparty: string;
  contractType: "NDA" | "MSA" | "TENDER" | "VENDOR_SLA";
  expiresAt: string;
  status: "ACTIVE" | "REVIEW" | "EXPIRED";
}

const LegalContractSchema = new Schema<ILegalContract>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    contractNumber: { type: String, required: true, uppercase: true },
    title: { type: String, required: true },
    counterparty: { type: String, required: true },
    contractType: {
      type: String,
      enum: ["NDA", "MSA", "TENDER", "VENDOR_SLA"],
      default: "MSA",
    },
    expiresAt: { type: String, required: true },
    status: { type: String, enum: ["ACTIVE", "REVIEW", "EXPIRED"], default: "ACTIVE" },
  },
  { timestamps: true }
);

export function getLegalContractModel(conn: Connection): Model<ILegalContract> {
  return (
    (conn.models.LegalContract as Model<ILegalContract>) ||
    conn.model<ILegalContract>("LegalContract", LegalContractSchema)
  );
}

export interface IWorkflowDefinition {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  triggerEvent: string;
  actionSummary: string;
  isActive: boolean;
}

const WorkflowDefinitionSchema = new Schema<IWorkflowDefinition>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true },
    triggerEvent: { type: String, required: true },
    actionSummary: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export function getWorkflowDefinitionModel(conn: Connection): Model<IWorkflowDefinition> {
  return (
    (conn.models.WorkflowDefinition as Model<IWorkflowDefinition>) ||
    conn.model<IWorkflowDefinition>("WorkflowDefinition", WorkflowDefinitionSchema)
  );
}

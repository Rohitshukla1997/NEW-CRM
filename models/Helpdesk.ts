import { Schema, type Connection, type Model, type Types } from "mongoose";

export type TicketStatus = "OPEN" | "REPLIED" | "ON_HOLD" | "RESOLVED" | "CLOSED" | "OVERDUE";
export type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type TicketChannel = "EMAIL" | "PORTAL" | "PHONE" | "MANUAL" | "IMPORT";

export interface IHelpdeskStatusHistory {
  fromStatus: string;
  toStatus: string;
  changedAt: Date;
  changedById?: Types.ObjectId | null;
  changedByName: string;
  durationFromPrevMs: number;
}

export interface IHelpdeskTicket {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ticketNumber: string;
  subject: string;
  description: string;
  channel: TicketChannel;
  status: TicketStatus;
  priority: TicketPriority;
  category: string;
  subCategory: string;
  tags: string[];
  customerId?: Types.ObjectId | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  erpCustomerCode: string;
  assignedTeam: string;
  assignedToId?: Types.ObjectId | null;
  assignedToName: string;
  slaPolicyId?: Types.ObjectId | null;
  slaPolicyName: string;
  firstResponseDueAt?: Date | null;
  resolutionDueAt?: Date | null;
  firstRespondedAt?: Date | null;
  resolvedAt?: Date | null;
  onHoldStartedAt?: Date | null;
  totalOnHoldMinutes: number;
  slaBreached: boolean;
  customFields: Record<string, unknown>;
  mergedIntoTicketId?: Types.ObjectId | null;
  mergedFromTicketNumbers: string[];
  splitFromTicketId?: Types.ObjectId | null;
  splitFromTicketNumber: string;
  feedbackRating?: number | null;
  feedbackComment: string;
  feedbackSubmittedAt?: Date | null;
  supportEmailAddress: string;
  createdById?: Types.ObjectId | null;
  createdByName: string;
  department: string;
  statusHistory: IHelpdeskStatusHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskTicketSchema = new Schema<IHelpdeskTicket>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ticketNumber: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    channel: { type: String, enum: ["EMAIL", "PORTAL", "PHONE", "MANUAL", "IMPORT"], default: "MANUAL" },
    status: { type: String, enum: ["OPEN", "REPLIED", "ON_HOLD", "RESOLVED", "CLOSED", "OVERDUE"], default: "OPEN", index: true },
    priority: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "URGENT"], default: "MEDIUM", index: true },
    category: { type: String, default: "General", trim: true },
    subCategory: { type: String, default: "", trim: true },
    tags: [{ type: String, trim: true }],
    customerId: { type: Schema.Types.ObjectId, ref: "HelpdeskCustomer", default: null },
    customerName: { type: String, required: true, trim: true },
    customerEmail: { type: String, default: "", trim: true },
    customerPhone: { type: String, default: "", trim: true },
    erpCustomerCode: { type: String, default: "", trim: true },
    assignedTeam: { type: String, default: "Technical Support", trim: true },
    assignedToId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    assignedToName: { type: String, default: "Unassigned", trim: true },
    slaPolicyId: { type: Schema.Types.ObjectId, ref: "HelpdeskSlaPolicy", default: null },
    slaPolicyName: { type: String, default: "Standard SLA", trim: true },
    firstResponseDueAt: { type: Date, default: null },
    resolutionDueAt: { type: Date, default: null },
    firstRespondedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    onHoldStartedAt: { type: Date, default: null },
    totalOnHoldMinutes: { type: Number, default: 0 },
    slaBreached: { type: Boolean, default: false },
    customFields: { type: Schema.Types.Mixed, default: {} },
    mergedIntoTicketId: { type: Schema.Types.ObjectId, ref: "HelpdeskTicket", default: null },
    mergedFromTicketNumbers: [{ type: String }],
    splitFromTicketId: { type: Schema.Types.ObjectId, ref: "HelpdeskTicket", default: null },
    splitFromTicketNumber: { type: String, default: "" },
    feedbackRating: { type: Number, min: 1, max: 5, default: null },
    feedbackComment: { type: String, default: "" },
    feedbackSubmittedAt: { type: Date, default: null },
    supportEmailAddress: { type: String, default: "" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
    department: { type: String, default: "SUPPORT" },
    statusHistory: [
      {
        fromStatus: { type: String, default: "" },
        toStatus: { type: String, required: true },
        changedAt: { type: Date, default: Date.now },
        changedById: { type: Schema.Types.ObjectId, ref: "User", default: null },
        changedByName: { type: String, default: "" },
        durationFromPrevMs: { type: Number, default: 0 },
      },
    ],
  },
  { timestamps: true }
);

HelpdeskTicketSchema.index({ tenantId: 1, ticketNumber: 1 }, { unique: true });
HelpdeskTicketSchema.index({ tenantId: 1, status: 1, priority: 1, createdAt: -1 });

export interface IHelpdeskReaction {
  emoji: string;
  userId: string;
  userName: string;
}

export interface IHelpdeskComment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ticketId: Types.ObjectId;
  authorId?: Types.ObjectId | null;
  authorName: string;
  authorType: "AGENT" | "CUSTOMER" | "SYSTEM";
  isInternal: boolean;
  body: string;
  mentions: string[];
  reactions: IHelpdeskReaction[];
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskCommentSchema = new Schema<IHelpdeskComment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ticketId: { type: Schema.Types.ObjectId, ref: "HelpdeskTicket", required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    authorName: { type: String, required: true, trim: true },
    authorType: { type: String, enum: ["AGENT", "CUSTOMER", "SYSTEM"], default: "AGENT" },
    isInternal: { type: Boolean, default: false },
    body: { type: String, required: true },
    mentions: [{ type: String }],
    reactions: [
      {
        emoji: { type: String, required: true },
        userId: { type: String, required: true },
        userName: { type: String, required: true },
      },
    ],
  },
  { timestamps: true }
);

export interface IHelpdeskSavedReply {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  title: string;
  shortcut: string;
  category: string;
  body: string;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskSavedReplySchema = new Schema<IHelpdeskSavedReply>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    title: { type: String, required: true, trim: true },
    shortcut: { type: String, default: "", trim: true },
    category: { type: String, default: "General", trim: true },
    body: { type: String, required: true },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IHelpdeskSlaPolicy {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  description: string;
  priority: TicketPriority;
  category: string;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  businessHoursOnly: boolean;
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskSlaPolicySchema = new Schema<IHelpdeskSlaPolicy>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    priority: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "URGENT"], required: true },
    category: { type: String, default: "ALL" },
    firstResponseMinutes: { type: Number, required: true, min: 1 },
    resolutionMinutes: { type: Number, required: true, min: 5 },
    businessHoursOnly: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IHelpdeskAssignmentRule {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  description: string;
  mode: "DIRECT" | "ROUND_ROBIN" | "AUTOMATION";
  conditions: {
    channel?: string;
    priority?: string;
    category?: string;
    keyword?: string;
  };
  targetTeam: string;
  agentPool: { userId: string; name: string; email: string }[];
  roundRobinIndex: number;
  autoSetPriority?: string;
  autoAddTag?: string;
  isActive: boolean;
  executionCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskAssignmentRuleSchema = new Schema<IHelpdeskAssignmentRule>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    mode: { type: String, enum: ["DIRECT", "ROUND_ROBIN", "AUTOMATION"], default: "ROUND_ROBIN" },
    conditions: {
      channel: { type: String, default: "" },
      priority: { type: String, default: "" },
      category: { type: String, default: "" },
      keyword: { type: String, default: "" },
    },
    targetTeam: { type: String, default: "Technical Support" },
    agentPool: [
      {
        userId: { type: String, required: true },
        name: { type: String, required: true },
        email: { type: String, default: "" },
      },
    ],
    roundRobinIndex: { type: Number, default: 0 },
    autoSetPriority: { type: String, default: "" },
    autoAddTag: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    executionCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export interface IHelpdeskCustomer {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  email: string;
  phone: string;
  company: string;
  erpNextId: string;
  syncStatus: "SYNCED" | "PENDING" | "LOCAL";
  lastSyncedAt?: Date | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskCustomerSchema = new Schema<IHelpdeskCustomer>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    company: { type: String, default: "", trim: true },
    erpNextId: { type: String, default: "", trim: true },
    syncStatus: { type: String, enum: ["SYNCED", "PENDING", "LOCAL"], default: "LOCAL" },
    lastSyncedAt: { type: Date, default: null },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IHelpdeskKbArticle {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  title: string;
  slug: string;
  category: string;
  summary: string;
  content: string;
  isPublished: boolean;
  views: number;
  helpfulYes: number;
  helpfulNo: number;
  tags: string[];
  authorName: string;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskKbArticleSchema = new Schema<IHelpdeskKbArticle>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    category: { type: String, default: "Getting Started", trim: true },
    summary: { type: String, default: "" },
    content: { type: String, required: true },
    isPublished: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    helpfulYes: { type: Number, default: 0 },
    helpfulNo: { type: Number, default: 0 },
    tags: [{ type: String }],
    authorName: { type: String, default: "" },
  },
  { timestamps: true }
);

export interface IHelpdeskConfig {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  supportEmail: string;
  emailToTicketEnabled: boolean;
  autoAcknowledgeEmail: boolean;
  customFields: {
    key: string;
    label: string;
    type: "text" | "number" | "select" | "date";
    options?: string[];
    required?: boolean;
  }[];
  fieldDependencies: {
    parentField: string;
    parentValue: string;
    childField: string;
    allowedOptions: string[];
  }[];
  tags: { name: string; color: string }[];
  customViews: {
    id: string;
    name: string;
    filters: Record<string, string>;
    createdByName: string;
  }[];
  permissions: {
    roleLevel: number;
    roleLabel: string;
    canViewAll: boolean;
    canReply: boolean;
    canDelete: boolean;
    canManageSla: boolean;
    canManageRules: boolean;
    canManageSettings: boolean;
  }[];
  workflows: {
    fromStatus: TicketStatus;
    toStatus: TicketStatus;
    allowedMinLevel: number;
    requireComment: boolean;
  }[];
  erpNext: {
    enabled: boolean;
    instanceUrl: string;
    apiKeyMasked: string;
    twoWaySync: boolean;
    lastSyncAt?: Date | null;
  };
  updatedAt: Date;
}

const HelpdeskConfigSchema = new Schema<IHelpdeskConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    supportEmail: { type: String, default: "support@novacrm.io" },
    emailToTicketEnabled: { type: Boolean, default: true },
    autoAcknowledgeEmail: { type: Boolean, default: true },
    customFields: [
      {
        key: { type: String, required: true },
        label: { type: String, required: true },
        type: { type: String, enum: ["text", "number", "select", "date"], default: "text" },
        options: [{ type: String }],
        required: { type: Boolean, default: false },
      },
    ],
    fieldDependencies: [
      {
        parentField: { type: String, required: true },
        parentValue: { type: String, required: true },
        childField: { type: String, required: true },
        allowedOptions: [{ type: String }],
      },
    ],
    tags: [{ name: { type: String, required: true }, color: { type: String, default: "#2563eb" } }],
    customViews: [
      {
        id: { type: String, required: true },
        name: { type: String, required: true },
        filters: { type: Schema.Types.Mixed, default: {} },
        createdByName: { type: String, default: "" },
      },
    ],
    permissions: [
      {
        roleLevel: { type: Number, required: true },
        roleLabel: { type: String, required: true },
        canViewAll: { type: Boolean, default: true },
        canReply: { type: Boolean, default: true },
        canDelete: { type: Boolean, default: false },
        canManageSla: { type: Boolean, default: false },
        canManageRules: { type: Boolean, default: false },
        canManageSettings: { type: Boolean, default: false },
      },
    ],
    workflows: [
      {
        fromStatus: { type: String, required: true },
        toStatus: { type: String, required: true },
        allowedMinLevel: { type: Number, default: 7 },
        requireComment: { type: Boolean, default: false },
      },
    ],
    erpNext: {
      enabled: { type: Boolean, default: false },
      instanceUrl: { type: String, default: "https://erp.example.com" },
      apiKeyMasked: { type: String, default: "" },
      twoWaySync: { type: Boolean, default: true },
      lastSyncAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

export interface IHelpdeskCallLog {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ticketId?: Types.ObjectId | null;
  ticketNumber: string;
  customerName: string;
  phoneNumber: string;
  direction: "INBOUND" | "OUTBOUND";
  durationSeconds: number;
  outcome: "CONNECTED" | "MISSED" | "VOICEMAIL" | "RESOLVED";
  notes: string;
  recordingUrl: string;
  agentName: string;
  calledAt: Date;
  createdAt: Date;
}

const HelpdeskCallLogSchema = new Schema<IHelpdeskCallLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ticketId: { type: Schema.Types.ObjectId, ref: "HelpdeskTicket", default: null },
    ticketNumber: { type: String, default: "" },
    customerName: { type: String, required: true },
    phoneNumber: { type: String, required: true },
    direction: { type: String, enum: ["INBOUND", "OUTBOUND"], default: "INBOUND" },
    durationSeconds: { type: Number, default: 0 },
    outcome: { type: String, enum: ["CONNECTED", "MISSED", "VOICEMAIL", "RESOLVED"], default: "CONNECTED" },
    notes: { type: String, default: "" },
    recordingUrl: { type: String, default: "" },
    agentName: { type: String, default: "" },
    calledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export function getHelpdeskTicketModel(conn: Connection): Model<IHelpdeskTicket> {
  return (conn.models.HelpdeskTicket as Model<IHelpdeskTicket>) || conn.model<IHelpdeskTicket>("HelpdeskTicket", HelpdeskTicketSchema);
}
export function getHelpdeskCommentModel(conn: Connection): Model<IHelpdeskComment> {
  return (conn.models.HelpdeskComment as Model<IHelpdeskComment>) || conn.model<IHelpdeskComment>("HelpdeskComment", HelpdeskCommentSchema);
}
export function getHelpdeskSavedReplyModel(conn: Connection): Model<IHelpdeskSavedReply> {
  return (conn.models.HelpdeskSavedReply as Model<IHelpdeskSavedReply>) || conn.model<IHelpdeskSavedReply>("HelpdeskSavedReply", HelpdeskSavedReplySchema);
}
export function getHelpdeskSlaPolicyModel(conn: Connection): Model<IHelpdeskSlaPolicy> {
  return (conn.models.HelpdeskSlaPolicy as Model<IHelpdeskSlaPolicy>) || conn.model<IHelpdeskSlaPolicy>("HelpdeskSlaPolicy", HelpdeskSlaPolicySchema);
}
export function getHelpdeskAssignmentRuleModel(conn: Connection): Model<IHelpdeskAssignmentRule> {
  return (conn.models.HelpdeskAssignmentRule as Model<IHelpdeskAssignmentRule>) || conn.model<IHelpdeskAssignmentRule>("HelpdeskAssignmentRule", HelpdeskAssignmentRuleSchema);
}
export function getHelpdeskCustomerModel(conn: Connection): Model<IHelpdeskCustomer> {
  return (conn.models.HelpdeskCustomer as Model<IHelpdeskCustomer>) || conn.model<IHelpdeskCustomer>("HelpdeskCustomer", HelpdeskCustomerSchema);
}
export function getHelpdeskKbArticleModel(conn: Connection): Model<IHelpdeskKbArticle> {
  return (conn.models.HelpdeskKbArticle as Model<IHelpdeskKbArticle>) || conn.model<IHelpdeskKbArticle>("HelpdeskKbArticle", HelpdeskKbArticleSchema);
}
export function getHelpdeskConfigModel(conn: Connection): Model<IHelpdeskConfig> {
  return (conn.models.HelpdeskConfig as Model<IHelpdeskConfig>) || conn.model<IHelpdeskConfig>("HelpdeskConfig", HelpdeskConfigSchema);
}
export function getHelpdeskCallLogModel(conn: Connection): Model<IHelpdeskCallLog> {
  return (conn.models.HelpdeskCallLog as Model<IHelpdeskCallLog>) || conn.model<IHelpdeskCallLog>("HelpdeskCallLog", HelpdeskCallLogSchema);
}

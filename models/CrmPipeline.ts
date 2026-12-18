import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ICrmClient {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  departmentHeadId?: Types.ObjectId | null;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  supervisorId?: Types.ObjectId | null;
  salesmanId?: Types.ObjectId | null;
  createdById?: Types.ObjectId | null;
  clientName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  companyName: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const CrmClientSchema = new Schema<ICrmClient>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "SALES", trim: true },
    supervisorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    salesmanId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    clientName: { type: String, required: true, trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    address: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    companyName: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

CrmClientSchema.index({ tenantId: 1, departmentHeadId: 1, phone: 1 });
CrmClientSchema.index({ tenantId: 1, email: 1 });

export function getCrmClientModel(conn: Connection): Model<ICrmClient> {
  return (
    (conn.models.CrmClient as Model<ICrmClient>) ||
    conn.model<ICrmClient>("CrmClient", CrmClientSchema)
  );
}

export type PipelineLeadStatus =
  | "new"
  | "in-progress"
  | "interested"
  | "completed"
  | "rejected";

export type PipelineLeadSource =
  | "manual"
  | "meta_ads"
  | "google_ads"
  | "linkedin_ads"
  | "bulk_import"
  | "flipkart"
  | "amazon";

export interface ICrmLead {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  clientId: Types.ObjectId;
  departmentHeadId?: Types.ObjectId | null;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  supervisorId?: Types.ObjectId | null;
  salesmanId?: Types.ObjectId | null;
  createdById?: Types.ObjectId | null;
  createdByRole: string;
  leadCode: string;
  leadTitle: string;
  name: string;
  shopName: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  notes: string;
  source: PipelineLeadSource;
  leadFrom: string;
  status: PipelineLeadStatus;
  value: number;
  metaLeadId?: string;
  googleLeadId?: string;
  linkedInLeadId?: string;
  isTestLead: boolean;
  customData: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const CrmLeadSchema = new Schema<ICrmLead>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: "CrmClient", required: true, index: true },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "SALES", trim: true },
    supervisorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    salesmanId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdByRole: { type: String, default: "STAFF" },
    leadCode: { type: String, required: true, uppercase: true, trim: true },
    leadTitle: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    shopName: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", lowercase: true, trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    source: {
      type: String,
      enum: ["manual", "meta_ads", "google_ads", "linkedin_ads", "bulk_import", "flipkart", "amazon"],
      default: "manual",
    },
    leadFrom: { type: String, default: "Direct" },
    status: {
      type: String,
      enum: ["new", "in-progress", "interested", "completed", "rejected"],
      default: "new",
    },
    value: { type: Number, default: 0, min: 0 },
    metaLeadId: { type: String, default: undefined },
    googleLeadId: { type: String, default: undefined },
    linkedInLeadId: { type: String, default: undefined },
    isTestLead: { type: Boolean, default: false },
    customData: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

CrmLeadSchema.index({ tenantId: 1, departmentHeadId: 1, status: 1, createdAt: -1 });
CrmLeadSchema.index({ tenantId: 1, leadCode: 1 }, { unique: true });

export function getCrmLeadModel(conn: Connection): Model<ICrmLead> {
  return (
    (conn.models.CrmLead as Model<ICrmLead>) ||
    conn.model<ICrmLead>("CrmLead", CrmLeadSchema)
  );
}

export interface ICrmAppointment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  leadId: Types.ObjectId;
  clientId: Types.ObjectId;
  confirmationId?: Types.ObjectId | null;
  departmentHeadId?: Types.ObjectId | null;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  assignedToId?: Types.ObjectId | null;
  assignedToName: string;
  createdById?: Types.ObjectId | null;
  meetingType: "In-Person" | "Virtual" | "Call";
  meetingDate: Date;
  appointmentTime: string;
  agenda: string;
  meetingLocation: string;
  meetingLink: string;
  notes: string;
  status: "Scheduled" | "Rescheduled" | "Cancelled" | "Completed";
  outcome: "PENDING" | "YES" | "NO" | "MAYBE";
  nextFollowUpDate?: Date | null;
  googleCalendarEventId: string;
  googleCalendarLink: string;
  quotationCode: string;
  invoiceName: string;
  invoiceUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

const CrmAppointmentSchema = new Schema<ICrmAppointment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    leadId: { type: Schema.Types.ObjectId, ref: "CrmLead", required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: "CrmClient", required: true, index: true },
    confirmationId: { type: Schema.Types.ObjectId, ref: "CrmConfirmation", default: null },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "SALES" },
    assignedToId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    assignedToName: { type: String, default: "" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    meetingType: {
      type: String,
      enum: ["In-Person", "Virtual", "Call"],
      default: "In-Person",
    },
    meetingDate: { type: Date, required: true },
    appointmentTime: { type: String, default: "11:00" },
    agenda: { type: String, default: "", trim: true },
    meetingLocation: { type: String, default: "", trim: true },
    meetingLink: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["Scheduled", "Rescheduled", "Cancelled", "Completed"],
      default: "Scheduled",
    },
    outcome: {
      type: String,
      enum: ["PENDING", "YES", "NO", "MAYBE"],
      default: "PENDING",
    },
    nextFollowUpDate: { type: Date, default: null },
    googleCalendarEventId: { type: String, default: "" },
    googleCalendarLink: { type: String, default: "" },
    quotationCode: { type: String, default: "" },
    invoiceName: { type: String, default: "" },
    invoiceUrl: { type: String, default: "" },
  },
  { timestamps: true }
);

CrmAppointmentSchema.index({ tenantId: 1, departmentHeadId: 1, meetingDate: -1 });

export function getCrmAppointmentModel(conn: Connection): Model<ICrmAppointment> {
  return (
    (conn.models.CrmAppointment as Model<ICrmAppointment>) ||
    conn.model<ICrmAppointment>("CrmAppointment", CrmAppointmentSchema)
  );
}

export interface ICrmConfirmation {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  appointmentId: Types.ObjectId;
  leadId: Types.ObjectId;
  clientId: Types.ObjectId;
  departmentHeadId?: Types.ObjectId | null;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  createdById?: Types.ObjectId | null;
  clientConfirmation: "YES" | "NO" | "MAYBE";
  installationDate?: Date | null;
  followUpDate?: Date | null;
  deliveryAddress: string;
  technicianName: string;
  clientFeedback: string;
  quotationCode: string;
  invoiceName: string;
  invoiceUrl: string;
  googleCalendarEventId: string;
  followUpCalendarEventId: string;
  createdAt: Date;
  updatedAt: Date;
}

const CrmConfirmationSchema = new Schema<ICrmConfirmation>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: "CrmAppointment", required: true, index: true },
    leadId: { type: Schema.Types.ObjectId, ref: "CrmLead", required: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: "CrmClient", required: true, index: true },
    departmentHeadId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "SALES" },
    createdById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    clientConfirmation: {
      type: String,
      enum: ["YES", "NO", "MAYBE"],
      default: "YES",
    },
    installationDate: { type: Date, default: null },
    followUpDate: { type: Date, default: null },
    deliveryAddress: { type: String, default: "", trim: true },
    technicianName: { type: String, default: "", trim: true },
    clientFeedback: { type: String, default: "", trim: true },
    quotationCode: { type: String, default: "", trim: true },
    invoiceName: { type: String, default: "" },
    invoiceUrl: { type: String, default: "" },
    googleCalendarEventId: { type: String, default: "" },
    followUpCalendarEventId: { type: String, default: "" },
  },
  { timestamps: true }
);

CrmConfirmationSchema.index({ tenantId: 1, departmentHeadId: 1, clientConfirmation: 1 });

export function getCrmConfirmationModel(conn: Connection): Model<ICrmConfirmation> {
  return (
    (conn.models.CrmConfirmation as Model<ICrmConfirmation>) ||
    conn.model<ICrmConfirmation>("CrmConfirmation", CrmConfirmationSchema)
  );
}

export type L4SocialPlatform =
  | "GOOGLE_CALENDAR"
  | "GOOGLE_ADS"
  | "META_ADS"
  | "LINKEDIN_ADS"
  | "FLIPKART"
  | "AMAZON";

export interface IL4SocialIntegration {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  ownerId: Types.ObjectId; // Strictly Level 4 DEPARTMENT_HEAD user._id
  orgUnitId?: Types.ObjectId | null;
  orgUnitName: string;
  department: string;
  platform: L4SocialPlatform;
  status: "CONNECTED" | "DISCONNECTED";
  accountLabel: string;
  pageId: string;
  pageName: string;
  clientId: string;
  encryptedSecret: string;
  encryptedToken: string;
  webhookKey: string;
  webhookUrl: string;
  syncedCount: number;
  lastSyncedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const L4SocialIntegrationSchema = new Schema<IL4SocialIntegration>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    orgUnitName: { type: String, default: "" },
    department: { type: String, default: "" },
    platform: {
      type: String,
      enum: ["GOOGLE_CALENDAR", "GOOGLE_ADS", "META_ADS", "LINKEDIN_ADS", "FLIPKART", "AMAZON"],
      required: true,
    },
    status: {
      type: String,
      enum: ["CONNECTED", "DISCONNECTED"],
      default: "DISCONNECTED",
    },
    accountLabel: { type: String, default: "" },
    pageId: { type: String, default: "" },
    pageName: { type: String, default: "" },
    clientId: { type: String, default: "" },
    encryptedSecret: { type: String, default: "" },
    encryptedToken: { type: String, default: "" },
    webhookKey: { type: String, default: "" },
    webhookUrl: { type: String, default: "" },
    syncedCount: { type: Number, default: 0 },
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Unique per L4 owner + platform so two L4 heads NEVER share or overwrite each other
L4SocialIntegrationSchema.index({ tenantId: 1, ownerId: 1, platform: 1 }, { unique: true });

export function getL4SocialIntegrationModel(
  conn: Connection
): Model<IL4SocialIntegration> {
  return (
    (conn.models.L4SocialIntegration as Model<IL4SocialIntegration>) ||
    conn.model<IL4SocialIntegration>("L4SocialIntegration", L4SocialIntegrationSchema)
  );
}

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

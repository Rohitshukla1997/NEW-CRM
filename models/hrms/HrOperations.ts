import { Schema, type Connection, type Model, type Types } from "mongoose";

export const HR_NOTIFICATION_CATEGORIES = [
  "LEAVE",
  "ATTENDANCE",
  "ROSTER",
  "HOLIDAY",
  "PAYROLL",
  "ONBOARDING",
  "POLICY",
  "REQUEST",
] as const;

export interface IHRNotification {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientUserId: Types.ObjectId;
  category: (typeof HR_NOTIFICATION_CATEGORIES)[number];
  title: string;
  message: string;
  linkUrl?: string;
  channel: "IN_APP" | "EMAIL";
  isRead: boolean;
  readAt?: Date | null;
  createdAt: Date;
}

const HRNotificationSchema = new Schema<IHRNotification>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    recipientUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    category: {
      type: String,
      enum: HR_NOTIFICATION_CATEGORIES,
      default: "REQUEST",
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    linkUrl: { type: String, default: "/dashboard/hrms/self-service" },
    channel: { type: String, enum: ["IN_APP", "EMAIL"], default: "IN_APP" },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

HRNotificationSchema.index({ tenantId: 1, recipientUserId: 1, isRead: 1, createdAt: -1 });

export function getHRNotificationModel(
  conn: Connection
): Model<IHRNotification> {
  return (
    (conn.models.HrmsNotification as Model<IHRNotification>) ||
    conn.model<IHRNotification>("HrmsNotification", HRNotificationSchema)
  );
}

export const HR_REQUEST_CATEGORIES = [
  "EXPERIENCE_LETTER",
  "SALARY_CERTIFICATE",
  "ADDRESS_CHANGE",
  "BANK_UPDATE",
  "PAYROLL_QUERY",
  "GENERAL",
] as const;

export interface IHRRequest {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  category: (typeof HR_REQUEST_CATEGORIES)[number];
  subject: string;
  description: string;
  status: "OPEN" | "IN_REVIEW" | "RESOLVED" | "REJECTED";
  resolutionNote?: string;
  resolvedBy?: Types.ObjectId | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const HRRequestSchema = new Schema<IHRRequest>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: {
      type: Schema.Types.ObjectId,
      ref: "HrmsEmployee",
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    fullName: { type: String, required: true },
    category: {
      type: String,
      enum: HR_REQUEST_CATEGORIES,
      default: "GENERAL",
    },
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["OPEN", "IN_REVIEW", "RESOLVED", "REJECTED"],
      default: "OPEN",
      index: true,
    },
    resolutionNote: { type: String, default: "" },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export function getHRRequestModel(conn: Connection): Model<IHRRequest> {
  return (
    (conn.models.HrmsHrRequest as Model<IHRRequest>) ||
    conn.model<IHRRequest>("HrmsHrRequest", HRRequestSchema)
  );
}

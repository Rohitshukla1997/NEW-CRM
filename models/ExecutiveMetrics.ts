import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IGitHubActivity {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeName: string;
  githubUsername: string;
  repo: string;
  commitsPushed: number;
  linesAdded: number;
  linesDeleted: number;
  prsMerged: number;
  reviewsCompleted: number;
  sprintTasksClosed: number;
  ciPassRate: number;
  updatedAt: Date;
}

const GitHubActivitySchema = new Schema<IGitHubActivity>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeName: { type: String, required: true },
    githubUsername: { type: String, required: true },
    repo: { type: String, required: true },
    commitsPushed: { type: Number, default: 0 },
    linesAdded: { type: Number, default: 0 },
    linesDeleted: { type: Number, default: 0 },
    prsMerged: { type: Number, default: 0 },
    reviewsCompleted: { type: Number, default: 0 },
    sprintTasksClosed: { type: Number, default: 0 },
    ciPassRate: { type: Number, default: 100 },
  },
  { timestamps: true }
);

export function getGitHubActivityModel(conn: Connection): Model<IGitHubActivity> {
  return (
    (conn.models.GitHubActivity as Model<IGitHubActivity>) ||
    conn.model<IGitHubActivity>("GitHubActivity", GitHubActivitySchema)
  );
}

export interface IChannelRevenue {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  category: "SOCIAL" | "SHOPPING" | "MANUAL" | "SAAS_AMC";
  channelName: string; // e.g., Meta FB/IG, WhatsApp, Amazon, Flipkart, Manual Invoice, SaaS Renewals
  ordersCount: number;
  bookedSales: number;
  invoicedRevenue: number;
  cashCollected: number;
  marketplaceFees: number;
  returnsAmount: number;
  branchName: string;
}

const ChannelRevenueSchema = new Schema<IChannelRevenue>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    category: {
      type: String,
      enum: ["SOCIAL", "SHOPPING", "MANUAL", "SAAS_AMC"],
      required: true,
    },
    channelName: { type: String, required: true },
    ordersCount: { type: Number, default: 0 },
    bookedSales: { type: Number, default: 0 },
    invoicedRevenue: { type: Number, default: 0 },
    cashCollected: { type: Number, default: 0 },
    marketplaceFees: { type: Number, default: 0 },
    returnsAmount: { type: Number, default: 0 },
    branchName: { type: String, default: "HQ" },
  },
  { timestamps: true }
);

export function getChannelRevenueModel(conn: Connection): Model<IChannelRevenue> {
  return (
    (conn.models.ChannelRevenue as Model<IChannelRevenue>) ||
    conn.model<IChannelRevenue>("ChannelRevenue", ChannelRevenueSchema)
  );
}

export interface IExpenseRecord {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  category: "EMPLOYEE_EXPENSE" | "BRANCH_EXPENSE" | "COGS" | "PAYROLL_AGG";
  label: string;
  amount: number;
  status: "APPROVED" | "PENDING";
  branchName: string;
}

const ExpenseRecordSchema = new Schema<IExpenseRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    category: {
      type: String,
      enum: ["EMPLOYEE_EXPENSE", "BRANCH_EXPENSE", "COGS", "PAYROLL_AGG"],
      required: true,
    },
    label: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["APPROVED", "PENDING"], default: "APPROVED" },
    branchName: { type: String, default: "HQ" },
  },
  { timestamps: true }
);

export function getExpenseRecordModel(conn: Connection): Model<IExpenseRecord> {
  return (
    (conn.models.ExpenseRecord as Model<IExpenseRecord>) ||
    conn.model<IExpenseRecord>("ExpenseRecord", ExpenseRecordSchema)
  );
}

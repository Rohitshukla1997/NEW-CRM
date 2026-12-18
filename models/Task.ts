import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface ITaskSection {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  description: string;
  organizationName: string;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  ownerId: Types.ObjectId;
  ownerName: string;
  ownerHierarchyLevel: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TaskSectionSchema = new Schema<ITaskSection>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    organizationName: { type: String, default: "", trim: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    department: { type: String, default: "OPERATIONS", trim: true },
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ownerName: { type: String, default: "" },
    ownerHierarchyLevel: { type: Number, required: true, min: 0, max: 10 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

TaskSectionSchema.index({ tenantId: 1, name: 1, department: 1 });

export function getTaskSectionModel(conn: Connection): Model<ITaskSection> {
  return (
    (conn.models.TaskSection as Model<ITaskSection>) ||
    conn.model<ITaskSection>("TaskSection", TaskSectionSchema)
  );
}

export interface ITask {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  sectionId?: Types.ObjectId | null;
  sectionName: string;
  title: string;
  description: string;
  organizationName: string;
  orgUnitId?: Types.ObjectId | null;
  department: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";
  assigneeId?: Types.ObjectId | null;
  assigneeName: string;
  assigneeEmail: string;
  assigneeRoleTitle: string;
  assigneeHierarchyLevel: number;
  assignedById?: Types.ObjectId | null;
  assignedByName: string;
  assignedByHierarchyLevel: number;
  completionNote: string;
  completedAt?: Date | null;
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
    sectionId: { type: Schema.Types.ObjectId, ref: "TaskSection", default: null, index: true },
    sectionName: { type: String, default: "General", trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    organizationName: { type: String, default: "", trim: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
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
    assigneeId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    assigneeName: { type: String, default: "Field Staff" },
    assigneeEmail: { type: String, default: "" },
    assigneeRoleTitle: { type: String, default: "" },
    assigneeHierarchyLevel: { type: Number, default: 7, min: 0, max: 10 },
    assignedById: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    assignedByName: { type: String, default: "" },
    assignedByHierarchyLevel: { type: Number, default: 0, min: 0, max: 10 },
    completionNote: { type: String, default: "" },
    completedAt: { type: Date, default: null },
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

TaskSchema.index({ tenantId: 1, sectionId: 1, status: 1 });
TaskSchema.index({ tenantId: 1, assigneeId: 1, status: 1 });

export function getTaskModel(conn: Connection): Model<ITask> {
  if (conn.models.Task && !conn.models.Task.schema.path("sectionId")) {
    conn.deleteModel("Task");
  }
  return (conn.models.Task as Model<ITask>) || conn.model<ITask>("Task", TaskSchema);
}

export interface ITodoItem {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  userName: string;
  roleCode: string;
  roleTitle: string;
  hierarchyLevel: number;
  department: string;
  title: string;
  notes: string;
  category: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "TODO" | "IN_PROGRESS" | "DONE";
  dueAt?: Date | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const TodoItemSchema = new Schema<ITodoItem>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    userName: { type: String, default: "" },
    roleCode: { type: String, default: "" },
    roleTitle: { type: String, default: "" },
    hierarchyLevel: { type: Number, required: true, min: 0, max: 10 },
    department: { type: String, default: "" },
    title: { type: String, required: true, trim: true },
    notes: { type: String, default: "", trim: true },
    category: { type: String, default: "General", trim: true },
    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      default: "MEDIUM",
    },
    status: {
      type: String,
      enum: ["TODO", "IN_PROGRESS", "DONE"],
      default: "TODO",
    },
    dueAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

TodoItemSchema.index({ tenantId: 1, userId: 1, status: 1, createdAt: -1 });

export function getTodoItemModel(conn: Connection): Model<ITodoItem> {
  return (
    (conn.models.TodoItem as Model<ITodoItem>) ||
    conn.model<ITodoItem>("TodoItem", TodoItemSchema)
  );
}

export interface IGitHubPushPullLog {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId?: Types.ObjectId | null;
  developerName: string;
  githubUsername: string;
  hierarchyLevel: number;
  department: string;
  organizationName: string;
  repo: string;
  branch: string;
  actionType: "PUSH" | "PULL" | "PR_OPENED" | "PR_MERGED";
  commitSha: string;
  commitMessage: string;
  filesChanged: number;
  linesAdded: number;
  linesDeleted: number;
  linkedTaskId?: Types.ObjectId | null;
  linkedTaskTitle: string;
  source: "MANUAL" | "GITHUB_WEBHOOK" | "GIT_LOCAL";
  status: "SUCCESS" | "CONFLICT" | "FAILED";
  eventAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const GitHubPushPullLogSchema = new Schema<IGitHubPushPullLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    developerName: { type: String, required: true, trim: true },
    githubUsername: { type: String, default: "", trim: true },
    hierarchyLevel: { type: Number, default: 7, min: 0, max: 10 },
    department: { type: String, default: "ENGINEERING", trim: true },
    organizationName: { type: String, default: "", trim: true },
    repo: { type: String, required: true, trim: true },
    branch: { type: String, default: "main", trim: true },
    actionType: {
      type: String,
      enum: ["PUSH", "PULL", "PR_OPENED", "PR_MERGED"],
      default: "PUSH",
    },
    commitSha: { type: String, default: "", trim: true },
    commitMessage: { type: String, required: true, trim: true },
    filesChanged: { type: Number, default: 1, min: 0 },
    linesAdded: { type: Number, default: 0, min: 0 },
    linesDeleted: { type: Number, default: 0, min: 0 },
    linkedTaskId: { type: Schema.Types.ObjectId, ref: "Task", default: null },
    linkedTaskTitle: { type: String, default: "", trim: true },
    source: {
      type: String,
      enum: ["MANUAL", "GITHUB_WEBHOOK", "GIT_LOCAL"],
      default: "MANUAL",
    },
    status: {
      type: String,
      enum: ["SUCCESS", "CONFLICT", "FAILED"],
      default: "SUCCESS",
    },
    eventAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

GitHubPushPullLogSchema.index({ tenantId: 1, eventAt: -1 });
GitHubPushPullLogSchema.index({ tenantId: 1, repo: 1, actionType: 1 });

export function getGitHubPushPullLogModel(conn: Connection): Model<IGitHubPushPullLog> {
  return (
    (conn.models.GitHubPushPullLog as Model<IGitHubPushPullLog>) ||
    conn.model<IGitHubPushPullLog>("GitHubPushPullLog", GitHubPushPullLogSchema)
  );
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

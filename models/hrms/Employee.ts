import { Schema, type Connection, type Model, type Types } from "mongoose";

export type EmploymentType = "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN";
export type EmployeeStatus = "ACTIVE" | "PROBATION" | "ON_LEAVE" | "NOTICE" | "EXITED";

export interface IEmployeeProfile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  employeeId: string;
  fullName: string;
  avatarUrl?: string;
  email: string;
  mobile?: string;
  dob?: string;
  gender?: string;
  joiningDate: string;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  designation: string;
  position?: string;
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  branch?: string;
  teamName?: string;
  reportingTo?: Types.ObjectId | null;
  defaultShiftId?: Types.ObjectId | null;
  shiftHistory?: {
    attendancePolicyId?: Types.ObjectId | null;
    policyName?: string;
    shiftId?: Types.ObjectId | null;
    shiftCode?: string;
    shiftName?: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
  }[];
  salaryStructureId?: Types.ObjectId | null;
  baseSalary: number;
  bankDetails?: {
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
    ifsc?: string;
  };
  emergencyContact?: {
    name?: string;
    relation?: string;
    phone?: string;
  };
  isDeleted: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const HrmsEmployeeSchema = new Schema<IEmployeeProfile>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    employeeId: { type: String, required: true, uppercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    avatarUrl: { type: String, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    mobile: { type: String, default: "" },
    dob: { type: String, default: "" },
    gender: { type: String, default: "" },
    joiningDate: { type: String, default: () => new Date().toISOString().slice(0, 10) },
    employmentType: {
      type: String,
      enum: ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"],
      default: "FULL_TIME",
    },
    status: {
      type: String,
      enum: ["ACTIVE", "PROBATION", "ON_LEAVE", "NOTICE", "EXITED"],
      default: "ACTIVE",
    },
    designation: { type: String, required: true, trim: true },
    position: { type: String, default: "" },
    organizationName: { type: String, default: "", trim: true },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    branch: { type: String, default: "" },
    teamName: { type: String, default: "" },
    reportingTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    defaultShiftId: { type: Schema.Types.ObjectId, default: null },
    shiftHistory: {
      type: [
        {
          attendancePolicyId: {
            type: Schema.Types.ObjectId,
            ref: "HrmsAttendancePolicy",
            default: null,
          },
          policyName: { type: String, default: "" },
          shiftId: { type: Schema.Types.ObjectId, default: null },
          shiftCode: { type: String, default: "" },
          shiftName: { type: String, default: "" },
          effectiveFrom: { type: String, required: true },
          effectiveTo: { type: String, default: null },
        },
      ],
      default: [],
    },
    salaryStructureId: { type: Schema.Types.ObjectId, default: null },
    baseSalary: { type: Number, default: 50000, min: 0 },
    bankDetails: {
      bankName: { type: String, default: "" },
      accountHolder: { type: String, default: "" },
      accountNumber: { type: String, default: "" },
      ifsc: { type: String, default: "" },
    },
    emergencyContact: {
      name: { type: String, default: "" },
      relation: { type: String, default: "" },
      phone: { type: String, default: "" },
    },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

HrmsEmployeeSchema.index({ tenantId: 1, employeeId: 1 }, { unique: true });
HrmsEmployeeSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
HrmsEmployeeSchema.index({ tenantId: 1, organizationName: 1, orgUnitId: 1, status: 1 });

export function getHrmsEmployeeModel(conn: Connection): Model<IEmployeeProfile> {
  return (
    (conn.models.HrmsEmployee as Model<IEmployeeProfile>) ||
    conn.model<IEmployeeProfile>("HrmsEmployee", HrmsEmployeeSchema)
  );
}

export interface IEmployeeAssignment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  userId: Types.ObjectId;
  changeType: "ONBOARDING" | "TRANSFER" | "PROMOTION" | "MANAGER_CHANGE" | "OFFBOARDING";
  organizationName?: string;
  orgUnitId?: Types.ObjectId | null;
  branch?: string;
  teamName?: string;
  designation: string;
  reportingTo?: Types.ObjectId | null;
  effectiveFrom: string;
  effectiveUntil?: string | null;
  reason: string;
  changedBy?: Types.ObjectId | null;
  createdAt: Date;
}

const EmployeeAssignmentSchema = new Schema<IEmployeeAssignment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: { type: Schema.Types.ObjectId, ref: "HrmsEmployee", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    changeType: {
      type: String,
      enum: ["ONBOARDING", "TRANSFER", "PROMOTION", "MANAGER_CHANGE", "OFFBOARDING"],
      required: true,
    },
    organizationName: { type: String, default: "" },
    orgUnitId: { type: Schema.Types.ObjectId, ref: "OrgUnit", default: null },
    branch: { type: String, default: "" },
    teamName: { type: String, default: "" },
    designation: { type: String, required: true },
    reportingTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    effectiveFrom: { type: String, required: true },
    effectiveUntil: { type: String, default: null },
    reason: { type: String, default: "" },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getEmployeeAssignmentModel(conn: Connection): Model<IEmployeeAssignment> {
  return (
    (conn.models.EmployeeAssignment as Model<IEmployeeAssignment>) ||
    conn.model<IEmployeeAssignment>("EmployeeAssignment", EmployeeAssignmentSchema)
  );
}

export interface IEmployeeDocument {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  employeeProfileId: Types.ObjectId;
  title: string;
  category: "ID_PROOF" | "OFFER_LETTER" | "CONTRACT" | "TAX" | "OTHER";
  fileUrl: string;
  uploadedBy?: Types.ObjectId | null;
  verifiedBy?: Types.ObjectId | null;
  createdAt: Date;
}

const EmployeeDocumentSchema = new Schema<IEmployeeDocument>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    employeeProfileId: { type: Schema.Types.ObjectId, ref: "HrmsEmployee", required: true, index: true },
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["ID_PROOF", "OFFER_LETTER", "CONTRACT", "TAX", "OTHER"],
      default: "OTHER",
    },
    fileUrl: { type: String, required: true, trim: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export function getEmployeeDocumentModel(conn: Connection): Model<IEmployeeDocument> {
  return (
    (conn.models.EmployeeDocument as Model<IEmployeeDocument>) ||
    conn.model<IEmployeeDocument>("EmployeeDocument", EmployeeDocumentSchema)
  );
}

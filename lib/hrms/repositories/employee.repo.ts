import type { Connection } from "mongoose";
import {
  getEmployeeAssignmentModel,
  getEmployeeDocumentModel,
  getHrmsEmployeeModel,
  type IEmployeeProfile,
} from "@/models/hrms/Employee";
import { getUserModel } from "@/models/User";

export async function ensureUsersSyncedToHrmsEmployees(
  conn: Connection,
  tenantId: string
): Promise<void> {
  const User = getUserModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const EmployeeAssignment = getEmployeeAssignmentModel(conn);

  const [users, existingProfiles] = await Promise.all([
    User.find({ tenantId, hierarchyLevel: { $gte: 2, $lte: 7 } }).lean(),
    HrmsEmployee.find({ tenantId }).select("userId employeeId").lean(),
  ]);

  const existingUserIds = new Set(existingProfiles.map((p) => String(p.userId)));
  const existingEmpIds = new Set(existingProfiles.map((p) => p.employeeId));

  let seq = existingProfiles.length + 101;
  for (const u of users) {
    const uIdStr = String(u._id);
    if (existingUserIds.has(uIdStr)) continue;

    let empCode = u.employeeId?.trim().toUpperCase() || `EMP-${seq++}`;
    while (existingEmpIds.has(empCode)) {
      empCode = `EMP-${seq++}`;
    }
    existingEmpIds.add(empCode);

    const orgLabel = u.orgUnitName ?? "";
    const orgName = orgLabel.includes(" — ")
      ? orgLabel.split(" — ")[1]
      : orgLabel;

    const created = await HrmsEmployee.create({
      tenantId,
      userId: u._id,
      employeeId: empCode,
      fullName: u.name,
      email: u.email,
      mobile: u.mobile ?? "",
      joiningDate: new Date(u.createdAt ?? Date.now()).toISOString().slice(0, 10),
      employmentType: "FULL_TIME",
      status: u.isActive ? "ACTIVE" : "EXITED",
      designation: u.roleTitle,
      organizationName: orgName,
      orgUnitId: u.orgUnitId ?? null,
      teamName: u.teamName ?? "",
      reportingTo: u.managerId ?? null,
      baseSalary: 45000 + Math.max(0, 8 - u.hierarchyLevel) * 15000,
      createdBy: u.createdBy ?? null,
    });

    await EmployeeAssignment.create({
      tenantId,
      employeeProfileId: created._id,
      userId: u._id,
      changeType: "ONBOARDING",
      organizationName: orgName,
      orgUnitId: u.orgUnitId ?? null,
      teamName: u.teamName ?? "",
      designation: u.roleTitle,
      reportingTo: u.managerId ?? null,
      effectiveFrom: created.joiningDate,
      reason: "Initial profile sync",
      changedBy: u.createdBy ?? null,
    });
  }
}

export function maskEmployeeRecord(
  doc: Record<string, unknown>,
  maskedFields: Set<string>,
  isSelf: boolean
): Record<string, unknown> {
  if (isSelf && !maskedFields.has("self_override")) {
    return doc;
  }
  const clone = { ...doc };
  if (maskedFields.has("baseSalary")) {
    clone.baseSalary = "***MASKED***";
  }
  if (maskedFields.has("bankDetails") && clone.bankDetails && typeof clone.bankDetails === "object") {
    const bank = clone.bankDetails as Record<string, unknown>;
    clone.bankDetails = {
      bankName: bank.bankName ? "******" : "",
      accountHolder: bank.accountHolder ? "******" : "",
      accountNumber: bank.accountNumber
        ? `XXXX${String(bank.accountNumber).slice(-4)}`
        : "",
      ifsc: bank.ifsc ? "******" : "",
    };
  }
  return clone;
}

export async function getEmployeeProfileWithRelations(
  conn: Connection,
  tenantId: string,
  profileId: string
): Promise<{
  profile: IEmployeeProfile | null;
  assignments: unknown[];
  documents: unknown[];
}> {
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const EmployeeAssignment = getEmployeeAssignmentModel(conn);
  const EmployeeDocument = getEmployeeDocumentModel(conn);

  const profile = (await HrmsEmployee.findOne({
    _id: profileId,
    tenantId,
    isDeleted: false,
  }).lean()) as IEmployeeProfile | null;

  if (!profile) {
    return { profile: null, assignments: [], documents: [] };
  }

  const [assignments, documents] = await Promise.all([
    EmployeeAssignment.find({ tenantId, employeeProfileId: profile._id })
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .lean(),
    EmployeeDocument.find({ tenantId, employeeProfileId: profile._id })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return { profile, assignments, documents };
}

import bcrypt from "bcryptjs";
import type { Connection } from "mongoose";
import {
  getEmployeeAssignmentModel,
  getHrmsEmployeeModel,
} from "@/models/hrms/Employee";
import { getUserModel } from "@/models/User";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getAuditEventModel } from "@/models/AuditEvent";
import {
  assertCanManageTarget,
  resolveHrmsScope,
} from "@/lib/hrms/scope";
import {
  ensureUsersSyncedToHrmsEmployees,
  maskEmployeeRecord,
} from "@/lib/hrms/repositories/employee.repo";
import type { SessionUser } from "@/types/auth.types";
import type { z } from "zod";
import type {
  CreateEmployeeSchema,
  TransferEmployeeSchema,
  UpdateEmployeeSchema,
} from "@/lib/hrms/dto/employee.dto";

export async function listScopedEmployees(
  conn: Connection,
  actor: SessionUser,
  params: {
    page: number;
    limit: number;
    search: string;
    status?: string;
    employmentType?: string;
    organizationName?: string;
    orgUnitId?: string;
    sort?: string;
    order?: "asc" | "desc";
  }
) {
  await ensureUsersSyncedToHrmsEmployees(conn, actor.tenantId);

  const scope = await resolveHrmsScope(conn, actor, "Employee", "list");
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  const filter: Record<string, unknown> = {
    tenantId: actor.tenantId,
    isDeleted: false,
  };

  if (!scope.isUnrestricted) {
    filter.userId = { $in: Array.from(scope.visibleUserIds) };
  }
  if (params.status && params.status !== "ALL") {
    filter.status = params.status;
  }
  if (params.employmentType && params.employmentType !== "ALL") {
    filter.employmentType = params.employmentType;
  }
  if (params.organizationName && params.organizationName !== "ALL") {
    filter.organizationName = params.organizationName;
  }
  if (params.orgUnitId && params.orgUnitId !== "ALL") {
    filter.orgUnitId = params.orgUnitId;
  }
  if (params.search) {
    filter.$or = [
      { fullName: { $regex: params.search, $options: "i" } },
      { email: { $regex: params.search, $options: "i" } },
      { employeeId: { $regex: params.search, $options: "i" } },
      { designation: { $regex: params.search, $options: "i" } },
      { organizationName: { $regex: params.search, $options: "i" } },
    ];
  }

  const allowedSort = new Set([
    "employeeId",
    "fullName",
    "designation",
    "joiningDate",
    "status",
    "createdAt",
  ]);
  const sortField =
    params.sort && allowedSort.has(params.sort) ? params.sort : "employeeId";
  const sortDir = params.order === "desc" ? -1 : 1;

  const [rows, total, allUsers, orgUnits] = await Promise.all([
    HrmsEmployee.find(filter)
      .sort({ [sortField]: sortDir, createdAt: -1 })
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .lean(),
    HrmsEmployee.countDocuments(filter),
    User.find({ tenantId: actor.tenantId })
      .select("_id name email tier hierarchyLevel roleTitle orgUnitName")
      .lean(),
    OrgUnit.find({ tenantId: actor.tenantId, isActive: true })
      .sort({ organizationName: 1, name: 1 })
      .lean(),
  ]);

  const userMap = new Map(allUsers.map((u) => [String(u._id), u]));
  const orgMap = new Map(orgUnits.map((o) => [String(o._id), o]));

  const data = rows.map((row) => {
    const u = userMap.get(String(row.userId));
    const mgr = row.reportingTo ? userMap.get(String(row.reportingTo)) : undefined;
    const unit = row.orgUnitId ? orgMap.get(String(row.orgUnitId)) : undefined;
    const masked = maskEmployeeRecord(
      row as unknown as Record<string, unknown>,
      scope.maskedFields,
      String(row.userId) === actor.id
    );
    return {
      ...masked,
      hierarchyLevel: u?.hierarchyLevel ?? 7,
      tier: u?.tier ?? "STAFF",
      reportingToName: mgr?.name ?? "",
      reportingToTier: mgr?.tier ?? "",
      departmentName: unit?.name ?? "",
    };
  });

  const organizations = Array.from(
    new Set(orgUnits.map((o) => o.organizationName).filter(Boolean))
  );

  return {
    data,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
    options: {
      organizations,
      orgUnits: orgUnits.map((o) => ({
        _id: String(o._id),
        name: o.name,
        organizationName: o.organizationName,
      })),
      managers: allUsers
        .filter((u) => u.hierarchyLevel >= 2 && u.hierarchyLevel <= 6)
        .map((m) => ({
          _id: String(m._id),
          name: m.name,
          tier: m.tier,
          hierarchyLevel: m.hierarchyLevel,
          roleTitle: m.roleTitle,
          orgUnitName: m.orgUnitName ?? "",
        })),
    },
  };
}

export async function onboardEmployee(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  input: z.infer<typeof CreateEmployeeSchema>
) {
  if (actor.hierarchyLevel >= 6) {
    return {
      ok: false as const,
      status: 403,
      error: "Team Lead (L6) and Staff (L7) cannot onboard employees",
    };
  }

  const User = getUserModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const EmployeeAssignment = getEmployeeAssignmentModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const normalizedEmail = input.email.toLowerCase().trim();
  const existingEmail = await User.findOne({ email: normalizedEmail });
  if (existingEmail) {
    return { ok: false as const, status: 409, error: "Email already exists" };
  }

  const employeeId =
    input.employeeId?.trim().toUpperCase() ||
    `EMP-${Math.floor(100000 + Math.random() * 900000)}`;
  const existingEmpId = await HrmsEmployee.findOne({
    tenantId: actor.tenantId,
    employeeId,
  });
  if (existingEmpId) {
    return {
      ok: false as const,
      status: 409,
      error: `Employee ID ${employeeId} already exists`,
    };
  }

  const targetLevel =
    input.tier === "MANAGER" ? 5 : input.tier === "TEAM_LEAD" ? 6 : 7;
  if (targetLevel <= actor.hierarchyLevel) {
    return {
      ok: false as const,
      status: 403,
      error: `Hierarchy violation: Level ${actor.hierarchyLevel} cannot create Level ${targetLevel}`,
    };
  }

  let orgName = "";
  let orgUnitName = "";
  if (input.orgUnitId) {
    const unit = await OrgUnit.findOne({
      _id: input.orgUnitId,
      tenantId: actor.tenantId,
    }).lean();
    if (!unit) {
      return { ok: false as const, status: 400, error: "Selected OrgUnit not found" };
    }
    orgName = unit.organizationName || "";
    orgUnitName = orgName ? `${unit.name} — ${orgName}` : unit.name;
  }

  const passwordHash = await bcrypt.hash(input.password || "Welcome@123", 10);
  const userDoc = await User.create({
    tenantId: actor.tenantId,
    employeeId,
    name: input.fullName.trim(),
    email: normalizedEmail,
    mobile: input.mobile ?? "",
    passwordHash,
    roleCode: input.tier,
    roleTitle: input.designation.trim(),
    department: actor.department,
    tier: input.tier,
    hierarchyLevel: targetLevel,
    orgUnitId: input.orgUnitId || null,
    orgUnitName,
    teamName: input.teamName ?? "",
    managerId: input.reportingTo || actor.id,
    mustChangePassword: true,
    allowedModules: ["overview", "hrms", "tasks", "reports"],
    createdBy: actor.id,
    isActive: input.status !== "EXITED",
  });

  const profile = await HrmsEmployee.create({
    tenantId: actor.tenantId,
    userId: userDoc._id,
    employeeId,
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    mobile: input.mobile ?? "",
    dob: input.dob ?? "",
    gender: input.gender ?? "",
    joiningDate: input.joiningDate || new Date().toISOString().slice(0, 10),
    employmentType: input.employmentType,
    status: input.status,
    designation: input.designation.trim(),
    position: input.position ?? "",
    organizationName: orgName,
    orgUnitId: input.orgUnitId || null,
    branch: input.branch ?? "",
    teamName: input.teamName ?? "",
    reportingTo: input.reportingTo || actor.id,
    baseSalary: input.baseSalary,
    bankDetails: input.bankDetails ?? {},
    emergencyContact: input.emergencyContact ?? {},
    createdBy: actor.id,
  });

  await EmployeeAssignment.create({
    tenantId: actor.tenantId,
    employeeProfileId: profile._id,
    userId: userDoc._id,
    changeType: "ONBOARDING",
    organizationName: orgName,
    orgUnitId: input.orgUnitId || null,
    branch: input.branch ?? "",
    teamName: input.teamName ?? "",
    designation: input.designation.trim(),
    reportingTo: input.reportingTo || actor.id,
    effectiveFrom: profile.joiningDate,
    reason: "Employee onboarding",
    changedBy: actor.id,
  });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "create",
    resourceType: "Employee",
    resourceId: String(profile._id),
    decision: "ALLOW",
    reason: `Onboarded ${employeeId} (${input.tier})`,
    correlationId,
  });

  return { ok: true as const, data: profile };
}

export async function updateEmployeeProfile(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  profileId: string,
  input: z.infer<typeof UpdateEmployeeSchema>
) {
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const User = getUserModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const existing = await HrmsEmployee.findOne({
    _id: profileId,
    tenantId: actor.tenantId,
    isDeleted: false,
  });
  if (!existing) {
    return { ok: false as const, status: 404, error: "Employee not found" };
  }

  const scope = await resolveHrmsScope(conn, actor, "Employee", "update");
  const targetCheck = assertCanManageTarget(scope, String(existing.userId), false);
  if (!targetCheck.ok) {
    await AuditEvent.create({
      tenantId: actor.tenantId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: "update",
      resourceType: "Employee",
      resourceId: profileId,
      decision: "DENY",
      reason: targetCheck.reason,
      correlationId,
    });
    return { ok: false as const, status: targetCheck.status, error: targetCheck.reason };
  }

  const updates: Record<string, unknown> = {};
  if (input.fullName) updates.fullName = input.fullName;
  if (input.mobile !== undefined) updates.mobile = input.mobile;
  if (input.dob !== undefined) updates.dob = input.dob;
  if (input.gender !== undefined) updates.gender = input.gender;
  if (input.joiningDate) updates.joiningDate = input.joiningDate;
  if (input.employmentType) updates.employmentType = input.employmentType;
  if (input.status) updates.status = input.status;
  if (input.designation) updates.designation = input.designation;
  if (input.position !== undefined) updates.position = input.position;
  if (input.branch !== undefined) updates.branch = input.branch;
  if (input.teamName !== undefined) updates.teamName = input.teamName;
  if (input.baseSalary !== undefined && scope.canViewCompensation) {
    updates.baseSalary = input.baseSalary;
  }
  if (input.bankDetails && scope.canViewCompensation) {
    updates.bankDetails = { ...(existing.bankDetails ?? {}), ...input.bankDetails };
  }
  if (input.emergencyContact) {
    updates.emergencyContact = {
      ...(existing.emergencyContact ?? {}),
      ...input.emergencyContact,
    };
  }

  const updated = await HrmsEmployee.findOneAndUpdate(
    { _id: profileId, tenantId: actor.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();

  const userUpdates: Record<string, unknown> = {};
  if (input.fullName) userUpdates.name = input.fullName;
  if (input.mobile !== undefined) userUpdates.mobile = input.mobile;
  if (input.designation) userUpdates.roleTitle = input.designation;
  if (input.teamName !== undefined) userUpdates.teamName = input.teamName;
  if (input.status) userUpdates.isActive = input.status !== "EXITED";
  if (Object.keys(userUpdates).length > 0) {
    await User.updateOne({ _id: existing.userId }, { $set: userUpdates });
  }

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "Employee",
    resourceId: profileId,
    decision: "ALLOW",
    reason: `Updated employee ${existing.employeeId}`,
    correlationId,
  });

  return { ok: true as const, data: updated };
}

export async function transferOrPromoteEmployee(
  conn: Connection,
  actor: SessionUser,
  correlationId: string,
  profileId: string,
  input: z.infer<typeof TransferEmployeeSchema>
) {
  const HrmsEmployee = getHrmsEmployeeModel(conn);
  const EmployeeAssignment = getEmployeeAssignmentModel(conn);
  const OrgUnit = getOrgUnitModel(conn);
  const User = getUserModel(conn);
  const AuditEvent = getAuditEventModel(conn);

  const existing = await HrmsEmployee.findOne({
    _id: profileId,
    tenantId: actor.tenantId,
    isDeleted: false,
  });
  if (!existing) {
    return { ok: false as const, status: 404, error: "Employee not found" };
  }

  const scope = await resolveHrmsScope(conn, actor, "Employee", "update");
  const targetCheck = assertCanManageTarget(scope, String(existing.userId), false);
  if (!targetCheck.ok) {
    return { ok: false as const, status: targetCheck.status, error: targetCheck.reason };
  }

  let nextOrgName = existing.organizationName ?? "";
  let nextOrgUnitName = "";
  if (input.orgUnitId) {
    const unit = await OrgUnit.findOne({
      _id: input.orgUnitId,
      tenantId: actor.tenantId,
    }).lean();
    if (!unit) {
      return { ok: false as const, status: 400, error: "Target OrgUnit not found" };
    }
    nextOrgName = unit.organizationName || "";
    nextOrgUnitName = nextOrgName ? `${unit.name} — ${nextOrgName}` : unit.name;
  }

  // Close previous open assignment
  await EmployeeAssignment.updateMany(
    {
      tenantId: actor.tenantId,
      employeeProfileId: existing._id,
      effectiveUntil: null,
    },
    { $set: { effectiveUntil: input.effectiveFrom } }
  );

  const nextDesignation = input.designation ?? existing.designation;
  const nextReportingTo =
    input.reportingTo !== undefined ? input.reportingTo : existing.reportingTo;
  const nextStatus =
    input.changeType === "OFFBOARDING"
      ? "EXITED"
      : input.status ?? existing.status;

  await EmployeeAssignment.create({
    tenantId: actor.tenantId,
    employeeProfileId: existing._id,
    userId: existing.userId,
    changeType: input.changeType,
    organizationName: nextOrgName,
    orgUnitId: input.orgUnitId !== undefined ? input.orgUnitId : existing.orgUnitId,
    branch: input.branch ?? existing.branch ?? "",
    teamName: input.teamName ?? existing.teamName ?? "",
    designation: nextDesignation,
    reportingTo: nextReportingTo ?? null,
    effectiveFrom: input.effectiveFrom,
    reason: input.reason,
    changedBy: actor.id,
  });

  const updated = await HrmsEmployee.findOneAndUpdate(
    { _id: profileId, tenantId: actor.tenantId },
    {
      $set: {
        organizationName: nextOrgName,
        orgUnitId:
          input.orgUnitId !== undefined ? input.orgUnitId : existing.orgUnitId,
        branch: input.branch ?? existing.branch,
        teamName: input.teamName ?? existing.teamName,
        designation: nextDesignation,
        reportingTo: nextReportingTo ?? null,
        status: nextStatus,
      },
    },
    { returnDocument: "after" }
  ).lean();

  const userSync: Record<string, unknown> = {
    roleTitle: nextDesignation,
    teamName: input.teamName ?? existing.teamName ?? "",
    managerId: nextReportingTo ?? null,
    isActive: nextStatus !== "EXITED",
  };
  if (input.orgUnitId !== undefined) {
    userSync.orgUnitId = input.orgUnitId || null;
    userSync.orgUnitName = nextOrgUnitName;
  }
  await User.updateOne({ _id: existing.userId }, { $set: userSync });

  await AuditEvent.create({
    tenantId: actor.tenantId,
    actorId: actor.id,
    actorEmail: actor.email,
    action: "update",
    resourceType: "EmployeeAssignment",
    resourceId: profileId,
    decision: "ALLOW",
    reason: `${input.changeType}: ${input.reason}`,
    correlationId,
  });

  return { ok: true as const, data: updated };
}
